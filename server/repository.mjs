import {
  approveOperator,
  requestedEquipmentIds,
} from '../src/features/accreditations/domain/operatorApproval.ts';
import { randomUUID, createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  tables,
  cell,
  uuid,
  validateDraft,
  validateWizard,
  ensureAppendOnly,
  checkSignature,
} from './schema.mjs';
import { PortalError } from './errors.mjs';
import { evidenceFileLimit } from '../src/features/accreditations/domain/rules.ts';
import {
  applyPilotCommand,
  canEditDossier,
} from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { findDuplicate } from '../src/features/accreditations/domain/identity.ts';
import { newAltinaRun, decodeAltina, putAltina } from './altina.mjs';
import {
  ALTINA_LOGIC_VERSION,
  applyAltinaAction,
  altinaAllowsHumanReview,
  currentAltinaRun,
} from '../src/features/accreditations/domain/altina.ts';
import { createBrandCatalog } from './brand-catalog.mjs';
import { createContractorCatalog } from './contractor-catalog.mjs';
import { projectionFromData } from './registry-integrity.mjs';
const drive = 'https://www.googleapis.com/drive/v3/files';
const optionalTables = new Set(['TEA_Revision', 'TEA_Presentaciones', 'TEA_Altina']);
const folderMime = 'application/vnd.google-apps.folder';
class CanonicalRegistryUnavailable extends Error {}
const REGISTRY_UNAVAILABLE =
  'El registro canónico de certificados no está disponible o no pudo verificarse en este equipo. No se cargaron expedientes ni certificados usando solo Sheets. Revisa el estado del registro en la pantalla de conexión local.';

/** One local writer. Sheets has no distributed compare-and-swap; do not run multiple instances. */
export function createGoogleRepository(config, google) {
  const contractors = createContractorCatalog(config, google);
  const brands = createBrandCatalog(config, google);
  const sheetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}`;
  let queue = Promise.resolve();
  const serial = (action) => {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  };
  const api = (session, url, options) => google.api(session, url, options);
  const post = (session, url, body, method = 'POST') =>
    api(session, url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const assertWrite = (session) => {
    if (!google.canWrite(session))
      throw new PortalError(403, 'Vuelve a conectar Google y concede los permisos de escritura.');
  };
  async function sheetMetadata(session) {
    return api(session, `${sheetUrl}?fields=sheets(properties)`);
  }
  async function readTables(session, metadata) {
    const present = (metadata ?? (await sheetMetadata(session))).sheets.map((s) => s.properties);
    const names = Object.keys(tables).filter((name) => present.some((p) => p.title === name));
    if (!names.length) return null;
    if (Object.keys(tables).some((name) => !optionalTables.has(name) && !names.includes(name)))
      throw new PortalError(
        409,
        'La estructura de Sheets está incompleta. Usa Preparar hoja antes de continuar.',
      );
    const params = new URLSearchParams();
    names.forEach((name) => params.append('ranges', `'${name}'!A:G`));
    const result = await api(session, `${sheetUrl}/values:batchGet?${params}`);
    const data = { TEA_Revision: [], TEA_Presentaciones: [], TEA_Altina: [] };
    names.forEach((name, i) => {
      const values = result.valueRanges[i].values ?? [];
      if (JSON.stringify(values[0]) !== JSON.stringify(tables[name]))
        throw new PortalError(
          409,
          `Las columnas de ${name} cambiaron. No se sobrescribió la hoja.`,
        );
      data[name] = values.slice(1).filter((row) => row.some((v) => v !== ''));
    });
    if (!data.TEA_Config.some(([key, value]) => key === 'schema' && value === 'PORTAL-TEA-v1'))
      throw new PortalError(409, 'Versión de almacenamiento no reconocida.');
    return data;
  }
  async function writeTables(session, data, metadata) {
    const properties = (metadata ?? (await sheetMetadata(session))).sheets.map((s) => s.properties);
    const requests = [];
    for (const [name, header] of Object.entries(tables)) {
      const p = properties.find((p) => p.title === name);
      const values = [header, ...data[name]].map((row) => ({
        values: row.map((v) => ({ userEnteredValue: { stringValue: cell(String(v ?? '')) } })),
      }));
      const rowCount = Math.max(values.length, p.gridProperties.rowCount);
      if (values.length > p.gridProperties.rowCount)
        requests.push({
          appendDimension: {
            sheetId: p.sheetId,
            dimension: 'ROWS',
            length: values.length - p.gridProperties.rowCount,
          },
        });
      requests.push({
        updateCells: {
          range: {
            sheetId: p.sheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 0,
            endColumnIndex: header.length,
          },
          rows: values,
          fields: 'userEnteredValue',
        },
      });
    }
    await post(session, `${sheetUrl}:batchUpdate`, { requests });
  }
  async function prepareUnlocked(session) {
    assertWrite(session);
    let metadata = await sheetMetadata(session);
    const present = metadata.sheets.map((s) => s.properties.title);
    // Never overwrite an existing reserved sheet, even if its headers are unexpected.
    if (present.some((name) => name in tables)) {
      await readTables(session, metadata);
      if (Object.keys(tables).every((name) => present.includes(name))) return;
    }
    const requests = Object.entries(tables)
      .filter(([name]) => !present.includes(name))
      .flatMap(([title, header], index) => {
        const used = new Set(metadata.sheets.map((s) => s.properties.sheetId));
        let id = 10000 + index;
        while (used.has(id)) id += 1000;
        return [
          {
            addSheet: {
              properties: {
                title,
                sheetId: id,
                gridProperties: {
                  rowCount: 100,
                  columnCount: Math.max(7, header.length),
                  frozenRowCount: 1,
                },
              },
            },
          },
          {
            updateCells: {
              start: { sheetId: id, rowIndex: 0, columnIndex: 0 },
              rows: [
                { values: header.map((v) => ({ userEnteredValue: { stringValue: v } })) },
                ...(title === 'TEA_Config'
                  ? [
                      {
                        values: ['schema', 'PORTAL-TEA-v1'].map((v) => ({
                          userEnteredValue: { stringValue: v },
                        })),
                      },
                    ]
                  : []),
              ],
              fields: 'userEnteredValue',
            },
          },
        ];
      });
    await post(session, `${sheetUrl}:batchUpdate`, { requests });
    metadata = await sheetMetadata(session);
    await readTables(session, metadata);
  }
  function decode(data) {
    if (!data)
      return { initialized: false, records: [], relations: [], wizards: {}, revisions: {} };
    for (const name of ['TEA_Respuestas', 'TEA_Evidencias', 'TEA_Historial']) {
      const keys = data[name].map((r) => `${r[0]}/${r[1]}`);
      if (new Set(keys).size !== keys.length)
        throw new PortalError(409, `Hay filas duplicadas en ${name}. No se sobrescribieron datos.`);
    }
    const records = [],
      revisions = {},
      wizards = {};
    try {
      const ids = new Set();
      for (const [id, type, status, revision, , , payload] of data.TEA_Expedientes) {
        if (
          ids.has(id) ||
          !uuid(id) ||
          !Number.isSafeInteger(Number(revision)) ||
          Number(revision) < 1
        )
          throw new Error();
        ids.add(id);
        const core = JSON.parse(payload);
        if (core.id !== id || core.type !== type || core.status !== status) throw new Error();
        // Never present a certified dossier from Sheets alone when the canonical registry lacks it.
        if (core.code && !config.certificateRegistry?.get(id))
          throw new CanonicalRegistryUnavailable();
        const snapshots = new Map();
        for (const row of data.TEA_Presentaciones.filter((row) => row[0] === id)) {
          const parts = snapshots.get(row[1]) ?? [];
          if (!Number.isInteger(Number(row[2])) || parts[Number(row[2])] !== undefined)
            throw new Error();
          parts[Number(row[2])] = row[3];
          snapshots.set(row[1], parts);
        }
        const restoredSnapshots = [...snapshots.values()].map((parts) => {
          if (
            parts.some((part) => typeof part !== 'string') ||
            Object.keys(parts).length !== parts.length
          )
            throw new Error();
          return JSON.parse(parts.join(''));
        });
        const record = {
          ...core,
          ...(core.workflow
            ? {
                workflow: {
                  ...core.workflow,
                  events: data.TEA_Revision.filter((row) => row[0] === id).map((row) =>
                    JSON.parse(row[2]),
                  ),
                },
              }
            : {}),
          ...(restoredSnapshots.length ? { submittedSnapshots: restoredSnapshots } : {}),
          responses: Object.fromEntries(
            data.TEA_Respuestas.filter((r) => r[0] === id).map((r) => [r[1], JSON.parse(r[2])]),
          ),
          evidence: data.TEA_Evidencias.filter((r) => r[0] === id).map((r) => JSON.parse(r[2])),
          history: data.TEA_Historial.filter((r) => r[0] === id).map((r) => JSON.parse(r[2])),
        };
        validateDraft(record);
        const canonical = config.certificateRegistry?.get(record.id)?.record;
        records.push(canonical ?? record);
        revisions[id] = Number(revision);
      }
      for (const [id, payload] of data.TEA_Navegacion) {
        const record = records.find((r) => r.id === id);
        if (!record || wizards[id]) throw new Error();
        wizards[id] = validateWizard(JSON.parse(payload), record.type);
      }
      const relations = data.TEA_Relaciones.map((r) => JSON.parse(r[3]));
      return {
        initialized: true,
        records,
        relations,
        wizards,
        revisions,
        altinaRuns: decodeAltina(data.TEA_Altina),
        altinaEnabled: data.TEA_Config.some(([k, v]) => k === 'altina.enabled' && v === 'true'),
      };
    } catch (error) {
      if (error instanceof CanonicalRegistryUnavailable)
        throw new PortalError(503, REGISTRY_UNAVAILABLE);
      throw new PortalError(
        409,
        'La información de Sheets no cumple el esquema. No se cargó ni sobrescribió ningún expediente.',
      );
    }
  }
  async function assertFile(session, fileId, recordId, evidenceId, requirementId, slotId) {
    if (!/^[\w-]+$/.test(fileId)) throw new PortalError(400, 'Archivo no válido.');
    const meta = await api(
      session,
      `${drive}/${fileId}?fields=id,name,mimeType,size,parents,appProperties,trashed`,
    );
    if (
      meta.trashed ||
      meta.appProperties?.portal !== 'tea' ||
      meta.appProperties?.root !== config.folderId ||
      meta.appProperties?.record !== recordId ||
      meta.appProperties?.evidence !== evidenceId ||
      meta.appProperties?.requirement !== requirementId ||
      meta.appProperties?.slot !== slotId
    )
      throw new PortalError(403, 'El archivo no pertenece a este expediente de PORTAL TEA.');
    // Folder ancestry is checked as well as application tags; an ID alone is not authorization.
    const parent = meta.parents?.[0];
    if (!parent) throw new PortalError(403, 'Archivo fuera de la carpeta del portal.');
    const folder = await api(session, `${drive}/${parent}?fields=parents,trashed`);
    if (folder.trashed || !folder.parents?.includes(config.folderId))
      throw new PortalError(403, 'Archivo fuera de la carpeta del portal.');
    return meta;
  }
  async function upload(session, record, evidenceId, file) {
    assertWrite(session);
    validateDraft(record);
    const savedRecord = decode(await readTables(session)).records.find((r) => r.id === record.id);
    if (savedRecord && !canEditDossier(savedRecord))
      throw new PortalError(409, 'El expediente presentado está bloqueado para cargar archivos.');
    const evidence = record.evidence.find((e) => e.archivoId === evidenceId);
    if (
      !evidence ||
      evidence.externalFileId ||
      file.name !== evidence.filename ||
      file.type !== evidence.mimeType ||
      file.size !== evidence.size
    )
      throw new PortalError(400, 'Archivo y metadatos no coinciden.');
    const bytes = Buffer.from(await file.arrayBuffer());
    checkSignature(file, bytes);
    const params = new URLSearchParams({
      q: `trashed = false and appProperties has { key='portal' and value='tea' } and appProperties has { key='root' and value='${config.folderId}' } and appProperties has { key='evidence' and value='${evidenceId}' }`,
      fields: 'files(id)',
      pageSize: '2',
    });
    const existing = await api(session, `${drive}?${params}`);
    if (existing.files.length > 1)
      throw new PortalError(
        409,
        'Hay archivos duplicados. Revisa el almacenamiento antes de reintentar.',
      );
    if (existing.files.length) {
      const meta = await assertFile(
        session,
        existing.files[0].id,
        record.id,
        evidenceId,
        evidence.requisitoId,
        evidence.slotId,
      );
      if (
        meta.appProperties?.sha256 !== createHash('sha256').update(bytes).digest('hex') ||
        Number(meta.size) !== file.size ||
        meta.mimeType !== file.type ||
        meta.name !== file.name
      )
        throw new PortalError(409, 'El archivo remoto cambió.');
      return { ...evidence, storageProvider: 'google-drive', externalFileId: meta.id };
    }
    const children = await api(
      session,
      `${drive}?${new URLSearchParams({ q: `'${config.folderId}' in parents and trashed=false and mimeType='${folderMime}' and name='Evidencias'`, fields: 'files(id)', pageSize: '2' })}`,
    );
    if (children.files.length !== 1)
      throw new PortalError(409, 'Debe existir una única carpeta Evidencias dentro de PORTAL TEA.');
    const boundary = `tea-${randomUUID()}`;
    const metadata = {
      name: file.name,
      mimeType: file.type,
      parents: [children.files[0].id],
      appProperties: {
        sha256: createHash('sha256').update(bytes).digest('hex'),
        portal: 'tea',
        root: config.folderId,
        record: record.id,
        evidence: evidenceId,
        requirement: evidence.requisitoId,
        slot: evidence.slotId,
      },
    };
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${file.type}\r\n\r\n`,
      ),
      bytes,
      Buffer.from(`\r\n--${boundary}--`),
    ]);
    const result = await api(
      session,
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
    );
    return { ...evidence, storageProvider: 'google-drive', externalFileId: result.id };
  }
  async function commit(session, record, wizard, relations, revision, data, metadata) {
    const { responses, evidence, history, submittedSnapshots, workflow, ...core } = record;
    if (workflow) {
      core.workflow = structuredClone(workflow);
      delete core.workflow.events;
    }
    const snapshotRows = (submittedSnapshots ?? []).flatMap((snapshot) => {
      const encoded = JSON.stringify(snapshot);
      const parts = [];
      let chunk = '';
      for (const point of encoded) {
        if (chunk.length + point.length > 40000) {
          parts.push(chunk);
          chunk = '';
        }
        chunk += point;
      }
      parts.push(chunk);
      return parts.map((part, index) => [
        record.id,
        snapshot.id ?? `${snapshot.version}/${snapshot.capturedAt}`,
        String(index),
        part,
      ]);
    });
    data.TEA_Expedientes = [
      ...data.TEA_Expedientes.filter((r) => r[0] !== record.id),
      [
        record.id,
        record.type,
        record.status,
        String(revision + 1),
        String(record.version),
        record.updatedAt,
        cell(core),
      ],
    ];
    for (const [table, rows] of [
      [
        'TEA_Respuestas',
        Object.entries(responses).map(([id, value]) => [record.id, id, cell(value)]),
      ],
      ['TEA_Evidencias', evidence.map((e) => [record.id, e.archivoId, cell(e)])],
      ['TEA_Historial', history.map((h) => [record.id, h.id, cell(h)])],
      ['TEA_Navegacion', [[record.id, cell(wizard)]]],
      ['TEA_Revision', (workflow?.events ?? []).map((event) => [record.id, event.id, cell(event)])],
      ['TEA_Presentaciones', snapshotRows],
    ])
      data[table] = [...data[table].filter((r) => r[0] !== record.id), ...rows];
    // Relationships are additive; a save cannot delete historical links from another dossier.
    for (const r of relations) {
      const previous = data.TEA_Relaciones.find((row) => row[0] === r.id);
      if (previous && previous[3] !== cell(r))
        throw new PortalError(409, 'La relación remota cambió.');
      if (!previous) data.TEA_Relaciones.push([r.id, r.equipmentId, r.operatorId, cell(r)]);
    }
    await writeTables(session, data, metadata);
    return { revision: revision + 1, savedAt: new Date().toISOString() };
  }
  const provider = config.altinaProvider ?? { id: 'mock', simulated: true };
  return {
    altinaConfig: async (session) => {
      const state = decode(await readTables(session));
      return { enabled: state.altinaEnabled ?? false };
    },
    setAltinaConfig: (session, enabled) =>
      serial(async () => {
        assertWrite(session);
        if (!session.actor?.canReviewPilot)
          throw new PortalError(403, 'Solo el propietario administrador puede configurar Altina.');
        if (typeof enabled !== 'boolean')
          throw new PortalError(400, 'Configuración Altina no válida.');
        await prepareUnlocked(session);
        const metadata = await sheetMetadata(session),
          data = await readTables(session, metadata);
        data.TEA_Config = [
          ...data.TEA_Config.filter(
            ([k]) => !['altina.enabled', 'altina.updatedBy', 'altina.updatedAt'].includes(k),
          ),
          ['altina.enabled', String(enabled)],
          ['altina.updatedBy', session.actor.subject],
          ['altina.updatedAt', new Date().toISOString()],
        ];
        await writeTables(session, data, metadata);
        return { enabled };
      }),
    recoverAltina: (session, ageMs = 0) =>
      serial(async () => {
        assertWrite(session);
        await prepareUnlocked(session);
        const metadata = await sheetMetadata(session),
          data = await readTables(session, metadata);
        const interrupted = decodeAltina(data.TEA_Altina).filter(
          (r) =>
            r.state === 'Procesando' &&
            Date.now() - Date.parse(r.startedAt ?? r.requestedAt) >= ageMs,
        );
        for (const run of interrupted)
          putAltina(
            data,
            {
              ...run,
              state: 'Fallida',
              outcome: null,
              activeRequirement: undefined,
              updatedAt: new Date().toISOString(),
              finishedAt: new Date().toISOString(),
              error: {
                code: 'INTERRUPTED',
                message:
                  'El backend se reinició durante la prevalidación. Puedes reintentar o continuar a revisión humana.',
              },
            },
            cell,
          );
        if (interrupted.length) await writeTables(session, data, metadata);
      }),
    claimAltina: (session) =>
      serial(async () => {
        assertWrite(session);
        const metadata = await sheetMetadata(session),
          data = await readTables(session, metadata);
        const state = decode(data);
        const run = state.altinaRuns?.find((r) => r.state === 'Pendiente');
        if (!run) return;
        const record = state.records.find((r) => r.id === run.expedienteId);
        const snapshot = record?.submittedSnapshots?.find(
          (s) => s.id === run.presentationId && s.version === run.expedienteVersion,
        );
        const now = new Date().toISOString();
        if (
          !snapshot ||
          record.workflow?.altinaRunId !== run.id ||
          record.status !== 'En prevalidación' ||
          record.version !== run.expedienteVersion ||
          run.provider.id !== provider.id ||
          run.logicVersion !== ALTINA_LOGIC_VERSION
        ) {
          putAltina(
            data,
            {
              ...run,
              state: 'Fallida',
              outcome: null,
              updatedAt: now,
              finishedAt: now,
              error: {
                code: 'STALE_CONTEXT',
                message: 'La presentación o el proveedor ya no corresponde a esta ejecución.',
              },
            },
            cell,
          );
          await writeTables(session, data, metadata);
          return { skipped: true };
        }
        const equipmentIds = new Set(
          [
            ...requestedEquipmentIds(record.data),
            ...state.relations.filter((r) => r.operatorId === record.id).map((r) => r.equipmentId),
          ].filter(Boolean),
        );
        const targets = state.records
          .filter((r) => r.type === 'pemp-equipment' && equipmentIds.has(r.id))
          .map((r) => ({
            id: r.id,
            version: r.version,
            group: r.data.group,
            pempType: r.data.pempType,
            equipmentType: r.data.equipmentType,
          }));
        const missingTarget =
          !!record.data.targetEquipmentId &&
          !targets.some((t) => t.id === record.data.targetEquipmentId);
        const claimed = {
          ...run,
          state: 'Procesando',
          startedAt: now,
          updatedAt: now,
          ...(record.type === 'pemp-operator'
            ? { comparisonContext: { equipment: targets, missingTarget } }
            : {}),
        };
        putAltina(data, claimed, cell);
        await writeTables(session, data, metadata);
        return {
          run: claimed,
          previousInterpretations: state.altinaRuns
            .filter(
              (previous) =>
                previous.id !== run.id &&
                previous.expedienteId === run.expedienteId &&
                previous.requirementsVersion === run.requirementsVersion &&
                previous.provider.id === 'openai' &&
                !previous.provider.simulated &&
                previous.logicVersion === run.logicVersion,
            )
            .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
            .flatMap((previous) =>
              (previous.interpretations ?? [])
                .filter((i) => i.status === 'completed')
                .map((interpretation) => ({ runId: previous.id, interpretation })),
            ),
          snapshot: {
            ...snapshot,
            type: record.type,
            intendedEquipment: targets.map(({ group, pempType, equipmentType }) => ({
              group,
              pempType,
              equipmentType,
            })),
            targetEquipmentMissing: missingTarget,
          },
        };
      }),
    updateAltina: (session, id, patch) =>
      serial(async () => {
        assertWrite(session);
        const metadata = await sheetMetadata(session),
          data = await readTables(session, metadata),
          state = decode(data);
        const run = state.altinaRuns.find((r) => r.id === id);
        if (!run || run.state !== 'Procesando') return;
        const next = { ...run, ...patch, updatedAt: new Date().toISOString() };
        putAltina(data, next, cell);
        decodeAltina(data.TEA_Altina);
        const record = state.records.find((r) => r.id === run.expedienteId);
        if (
          next.state === 'Completada' &&
          next.outcome === 'Prevalidación conforme' &&
          record?.status === 'En prevalidación' &&
          record.workflow?.altinaRunId === id &&
          record.version === run.expedienteVersion &&
          record.submittedSnapshots?.at(-1)?.id === run.presentationId
        ) {
          const ready = structuredClone(record);
          ready.status = ready.observations.length ? 'Subsanación presentada' : 'Presentado';
          ready.updatedAt = next.updatedAt;
          ready.history.push({
            id: randomUUID(),
            at: next.updatedAt,
            actor: 'Altina',
            action: 'Altina: disponible para revisión humana',
            version: run.expedienteVersion,
            detail: JSON.stringify({ runId: id }),
          });
          validateDraft(ready);
          await commit(
            session,
            ready,
            state.wizards[record.id],
            [],
            state.revisions[record.id],
            data,
            metadata,
          );
        } else await writeTables(session, data, metadata);
      }),
    async readAltinaEvidence(session, runId, evidenceId) {
      const state = decode(await readTables(session));
      const run = state.altinaRuns.find((r) => r.id === runId && r.state === 'Procesando');
      const record = state.records.find((r) => r.id === run?.expedienteId);
      const snapshot = record?.submittedSnapshots?.find((s) => s.id === run?.presentationId);
      const evidence = snapshot?.evidence.find((e) => e.archivoId === evidenceId && !e.archived);
      if (
        !evidence?.externalFileId ||
        record.version !== run.expedienteVersion ||
        record.workflow?.altinaRunId !== runId
      )
        throw Object.assign(new PortalError(409, 'Evidencia fuera de la presentación vigente.'), {
          code: 'EVIDENCE_CONTEXT_INVALID',
        });
      let meta;
      try {
        meta = await assertFile(
          session,
          evidence.externalFileId,
          record.id,
          evidenceId,
          evidence.requisitoId,
          evidence.slotId,
        );
      } catch (error) {
        if (error.status === 403) error.code = 'EVIDENCE_CONTEXT_INVALID';
        throw error;
      }
      const response = await api(session, `${drive}/${evidence.externalFileId}?alt=media`, {
        binary: true,
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      if (
        bytes.length !== evidence.size ||
        meta.mimeType !== evidence.mimeType ||
        createHash('sha256').update(bytes).digest('hex') !== meta.appProperties.sha256
      )
        throw Object.assign(new PortalError(409, 'La evidencia fue modificada en Drive.'), {
          code: 'EVIDENCE_INTEGRITY_MISMATCH',
        });
      try {
        checkSignature({ type: evidence.mimeType }, bytes);
      } catch (error) {
        error.code = 'FILE_SIGNATURE_INVALID';
        throw error;
      }
      return bytes;
    },
    brands: (session) => serial(() => brands.read(session)),
    mutateBrand: (session, input) =>
      serial(async () => {
        assertWrite(session);
        return brands.mutate(session, input, decode(await readTables(session)).records);
      }),
    companies: (session) => serial(() => contractors.read(session)),
    prepareCompanies: (session) => serial(() => contractors.prepare(session)),
    addCompany: (session, input) =>
      serial(async () =>
        input?.action
          ? contractors.mutate(session, input, decode(await readTables(session)).records)
          : contractors.add(session, input),
      ),
    prepare: (session) => serial(() => prepareUnlocked(session)),
    load: async (session) => decode(await readTables(session)),
    /** Read-only certificate codes projected in Sheets, for reconciliation with the registry. */
    certificateProjection: (session) =>
      serial(async () => projectionFromData(await readTables(session))),
    upload: (...args) => serial(() => upload(...args)),
    save: (session, input) =>
      serial(async () => {
        assertWrite(session);
        const { wizard, relations = [], expectedRevision } = input;
        const record = JSON.parse(JSON.stringify(input.record));
        validateDraft(record);
        validateWizard(wizard, record.type);
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
          throw new PortalError(400, 'Revisión remota no válida.');
        await prepareUnlocked(session);
        const metadata = await sheetMetadata(session);
        const data = await readTables(session, metadata);
        const state = decode(data);
        const old = state.records.find((r) => r.id === record.id);
        await contractors.validate(session, record.data, old?.data);
        await brands.validate(session, record.data, old?.data);
        const revision = state.revisions[record.id] ?? 0;
        // A retry after a lost HTTP response is idempotent if the complete snapshot already matches.
        if (revision !== expectedRevision) {
          if (
            old &&
            isDeepStrictEqual(old, record) &&
            isDeepStrictEqual(state.wizards[record.id], wizard) &&
            Array.isArray(relations) &&
            relations.every((relation) =>
              state.relations.some((remote) => isDeepStrictEqual(remote, relation)),
            )
          )
            return { revision, savedAt: old.updatedAt };
          throw new PortalError(
            409,
            'Otro guardado modificó este expediente. Recarga antes de guardar; tus cambios locales siguen en pantalla.',
          );
        }
        if (old) {
          if (!canEditDossier(old))
            throw new PortalError(409, 'El expediente presentado está bloqueado para edición.');
          for (const key of [
            'status',
            'workflow',
            'observations',
            'reviews',
            'submittedSnapshots',
            'operatorAuthorizations',
            'compatibilityValidated',
          ]) {
            if (!isDeepStrictEqual(old[key], record[key]))
              throw new PortalError(
                403,
                'Los estados y observaciones solo se modifican con acciones de revisión del servidor.',
              );
          }
          ensureAppendOnly(old, record);
        } else if (record.status !== 'Borrador' || record.workflow)
          throw new PortalError(403, 'Un expediente nuevo debe ser un borrador.');
        if (record.type === 'pemp-operator' && findDuplicate(record, state.records))
          throw new PortalError(
            409,
            'Ya existe un expediente con la misma identidad o marca, modelo y serie.',
          );
        for (const e of record.evidence) {
          if (!e.externalFileId) {
            if (!e.archived)
              throw new PortalError(400, 'Hay evidencias que aún no se guardaron en Drive.');
            continue;
          }
          const previous = old?.evidence.find(
            (p) => p.archivoId === e.archivoId && p.externalFileId === e.externalFileId,
          );
          if (!previous) {
            const meta = await assertFile(
              session,
              e.externalFileId,
              record.id,
              e.archivoId,
              e.requisitoId,
              e.slotId,
            );
            if (
              Number(meta.size) !== e.size ||
              meta.mimeType !== e.mimeType ||
              meta.name !== e.filename
            )
              throw new PortalError(400, 'Los metadatos de Drive no coinciden.');
          }
          if (e.storageProvider !== 'google-drive')
            throw new PortalError(400, 'Proveedor documental no válido.');
        }
        if (!Array.isArray(relations) || relations.length > 500)
          throw new PortalError(400, 'Relaciones no válidas.');
        const known = [...state.records.filter((r) => r.id !== record.id), record];
        for (const relation of relations) {
          if (
            !uuid(relation.id) ||
            ![relation.equipmentId, relation.operatorId].includes(record.id) ||
            !known.some((r) => r.id === relation.equipmentId && r.type === 'pemp-equipment') ||
            !known.some((r) => r.id === relation.operatorId && r.type === 'pemp-operator')
          )
            throw new PortalError(400, 'Guarda ambos expedientes antes de guardar su relación.');
        }
        return commit(session, record, wizard, relations, revision, data, metadata);
      }),
    review: (session, input) =>
      serial(async () => {
        assertWrite(session);
        if (!session.actor) throw new PortalError(401, 'Debes volver a identificarte con Google.');
        if (
          !uuid(input.id) ||
          !uuid(input.command?.id) ||
          !Number.isSafeInteger(input.expectedRevision)
        )
          throw new PortalError(400, 'Operación de revisión no válida.');
        await prepareUnlocked(session);
        const actions = [
          'presentar',
          'corregir-altina',
          'continuar-revision-humana',
          'reintentar-altina',
          'iniciar-revision',
          'observar',
          'responder',
          'resolver',
          'conformidad-documental',
          'rechazar',
          'acreditar-equipo',
          'acreditar-operador',
        ];
        if (input.command.action === 'acreditar-equipo' && !session.actor.canAccreditEquipment)
          throw new PortalError(403, 'No tienes permiso de emisión de acreditaciones.');
        if (input.command.action === 'acreditar-equipo' && !config.certificateRegistry)
          throw new PortalError(
            config.certificateGate ? 503 : 403,
            config.certificateGate
              ? `No se puede emitir en este equipo. ${config.certificateGate.status().message}`
              : 'No tienes permiso de emisión de acreditaciones.',
          );
        if (!actions.includes(input.command.action))
          throw new PortalError(400, 'La aprobación oficial no está disponible.');
        if (
          [
            'iniciar-revision',
            'observar',
            'resolver',
            'conformidad-documental',
            'rechazar',
            'acreditar-operador',
          ].includes(input.command.action) &&
          !session.actor.canReviewPilot
        )
          throw new PortalError(403, 'Tu cuenta no está autorizada como revisor del piloto.');
        const command = { id: input.command.id, action: input.command.action };
        if (input.command.action === 'observar' && input.command.observations !== undefined) {
          if (
            !Array.isArray(input.command.observations) ||
            input.command.observations.length > 30 ||
            input.command.observations.some(
              (o) =>
                !o ||
                typeof o.text !== 'string' ||
                (o.requirementId !== undefined && typeof o.requirementId !== 'string') ||
                (o.observationId !== undefined && typeof o.observationId !== 'string'),
            )
          )
            throw new PortalError(400, 'Observaciones no válidas.');
          command.observations = input.command.observations.map(
            ({ text, requirementId, observationId }) => ({
              text,
              ...(requirementId ? { requirementId } : {}),
              ...(observationId ? { observationId } : {}),
            }),
          );
        }
        for (const key of ['text', 'requirementId', 'observationId', 'runId'])
          if (typeof input.command[key] === 'string') command[key] = input.command[key];
        const metadata = await sheetMetadata(session);
        const data = await readTables(session, metadata);
        const state = decode(data);
        const record = state.records.find((r) => r.id === input.id);
        if (!record) throw new PortalError(404, 'Guarda el expediente antes de presentarlo.');
        const revision = state.revisions[input.id];
        const already = record.workflow?.events.some((e) => e.id === command.id);
        if (
          already &&
          command.action === 'acreditar-equipo' &&
          data.TEA_Expedientes.some(
            (row) =>
              row[0] === record.id &&
              row[2] === 'Acreditado' &&
              JSON.parse(row[6]).code === record.code,
          )
        ) {
          // Validate actor and exact command even when retrying a confirmed emission.
          config.certificateRegistry.issue(record, command, session.actor);
          return { record, revision, savedAt: record.updatedAt };
        }
        if (revision !== input.expectedRevision && !already)
          throw new PortalError(
            409,
            'Otro guardado o revisión cambió el expediente. Recarga antes de continuar.',
          );
        if (
          ['presentar', 'acreditar-equipo', 'acreditar-operador'].includes(command.action) &&
          !already
        ) {
          for (const e of record.evidence.filter((e) => !e.archived)) {
            if (!e.externalFileId)
              throw new PortalError(400, 'Hay archivos pendientes de guardar en Drive.');
            const meta = await assertFile(
              session,
              e.externalFileId,
              record.id,
              e.archivoId,
              e.requisitoId,
              e.slotId,
            );
            if (Number(meta.size) !== e.size || meta.mimeType !== e.mimeType)
              throw new PortalError(409, 'Una evidencia de Drive cambió.');
            if (['acreditar-equipo', 'acreditar-operador'].includes(command.action)) {
              const response = await api(session, `${drive}/${e.externalFileId}?alt=media`, {
                binary: true,
              });
              const bytes = Buffer.from(await response.arrayBuffer());
              if (
                bytes.length !== e.size ||
                createHash('sha256').update(bytes).digest('hex') !== meta.appProperties.sha256
              )
                throw new PortalError(
                  409,
                  'Una evidencia fue modificada en Drive. Solicita su subsanación antes de acreditar.',
                );
              checkSignature({ type: e.mimeType }, bytes);
            }
          }
        }
        // A new code is allocated only by the active single issuer, reconciled with this Sheets read.
        if (command.action === 'acreditar-equipo' && !config.certificateRegistry.get(record.id))
          config.certificateGate?.assertCanIssue(projectionFromData(data));
        let next;
        try {
          if (
            command.action === 'iniciar-revision' &&
            !altinaAllowsHumanReview(record, currentAltinaRun(record, state.altinaRuns))
          )
            throw new Error('Espera el resultado de Altina o utiliza Continuar a revisión humana.');
          next =
            command.action.endsWith('-altina') || command.action === 'continuar-revision-humana'
              ? applyAltinaAction(
                  record,
                  currentAltinaRun(record, state.altinaRuns),
                  command,
                  session.actor,
                  new Date().toISOString(),
                  randomUUID,
                )
              : command.action === 'acreditar-operador'
                ? approveOperator(
                    record,
                    state.records,
                    command,
                    session.actor,
                    new Date().toISOString(),
                  )
                : command.action === 'acreditar-equipo'
                  ? config.certificateRegistry.issue(record, command, session.actor)
                  : applyPilotCommand(
                      record,
                      command,
                      session.actor,
                      new Date().toISOString(),
                      randomUUID,
                    );
        } catch (e) {
          throw new PortalError(400, e.message);
        }
        if (next === record)
          return {
            record,
            revision,
            savedAt: record.updatedAt,
            altinaRuns: state.altinaRuns,
            altinaEnabled: state.altinaEnabled,
          };
        if (
          (record.type === 'pemp-equipment' || record.requirementsVersion === 'PEMP-OPERADOR-v2') &&
          (command.action === 'presentar' || command.action === 'reintentar-altina')
        ) {
          const run = newAltinaRun(
            next,
            command.id,
            command.action === 'reintentar-altina' || state.altinaEnabled,
            config.altinaProvider ?? { id: 'mock', simulated: true },
            command.action === 'reintentar-altina' ? record.workflow.altinaRunId : undefined,
          );
          putAltina(data, run, cell);
          next.workflow.altinaRunId = run.id;
          if (run.state === 'Pendiente') next.status = 'En prevalidación';
        }
        validateDraft(next);
        const wizard = state.wizards[record.id] ?? {
          step: 0,
          visited: 0,
          expanded: null,
          finalizedVersion: null,
        };
        let result;
        try {
          result = await commit(session, next, wizard, [], revision, data, metadata);
        } catch (e) {
          if (command.action === 'acreditar-equipo')
            throw new PortalError(
              503,
              'La acreditación y el PDF quedaron registrados en el servidor, pero falló la copia en Google. Recarga el expediente para recuperar el certificado; no vuelvas a crear el equipo.',
            );
          throw e;
        }
        return {
          ...result,
          record: next,
          altinaRuns: decodeAltina(data.TEA_Altina),
          altinaEnabled: state.altinaEnabled,
        };
      }),
    async download(session, evidenceId) {
      if (!uuid(evidenceId)) throw new PortalError(400, 'Archivo no válido.');
      const state = decode(await readTables(session));
      const e = state.records.flatMap((r) => r.evidence).find((e) => e.archivoId === evidenceId);
      if (!e?.externalFileId) throw new PortalError(404, 'Archivo no disponible en Drive.');
      const metadata = await assertFile(
        session,
        e.externalFileId,
        e.expedienteId,
        e.archivoId,
        e.requisitoId,
        e.slotId,
      );
      if (Number(metadata.size) !== e.size || metadata.mimeType !== e.mimeType)
        throw new PortalError(409, 'El archivo de Drive cambió respecto al expediente.');
      const response = await api(session, `${drive}/${e.externalFileId}?alt=media`, {
        binary: true,
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > evidenceFileLimit(e.requisitoId, e.slotId))
        throw new PortalError(413, 'Archivo demasiado grande.');
      return { bytes, mimeType: e.mimeType, filename: e.filename };
    },
  };
}

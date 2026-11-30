import { evidenceSlots } from '../src/features/accreditations/domain/rules.ts';
import { textPdf, photoJpeg } from './fixtures/evidence.mjs';
import { manualPdf } from './fixtures/manual.mjs';
import { equipmentRequirementsV1 } from '../src/features/accreditations/domain/requirements.ts';
import { activeAltinaEvaluators } from '../src/features/accreditations/domain/altinaEvaluators.ts';
import { evidenceTask } from '../server/altina-openai-schema.mjs';
import { PDFDocument } from 'pdf-lib';
import { OpenAIAltinaProvider, AltinaOpenAIError } from '../server/altina-openai.mjs';
import { openAIExtraction, openAIResponse, jsonResponse, unknown } from './fixtures/openai.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCertificateRegistry } from '../server/certificate-registry.mjs';
import { initialContractors } from '../src/features/contractors/data/companies.ts';
import { createGoogleRepository } from '../server/repository.mjs';
import { PortalError } from '../server/errors.mjs';
import { fieldsFor } from '../src/features/accreditations/domain/fields.ts';
import { validateDraft, checkSignature } from '../server/schema.mjs';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
const config = { spreadsheetId: 'TEST-SHEET', folderId: 'TEST-ROOT' };
const wizard = { step: 0, visited: 0, expanded: null, finalizedVersion: null };
function fixture(options = {}) {
  let sheets = [
    {
      properties: {
        title: 'Hoja 1',
        sheetId: 0,
        gridProperties: { rowCount: 100, columnCount: 10 },
      },
      values: [['DATOS AJENOS AL PORTAL']],
    },
  ];
  const files = new Map();
  const calls = [];
  let failNextWrite = false;
  const google = {
    canWrite: (session) => !!session.write,
    async api(session, raw, options = {}) {
      assert.ok(session);
      calls.push({ raw, options });
      const url = new URL(raw);
      if (url.hostname === 'sheets.googleapis.com') {
        if (url.pathname.endsWith(':batchUpdate')) {
          if (failNextWrite) {
            failNextWrite = false;
            throw new Error('TEST NETWORK FAILURE');
          }
          const next = structuredClone(sheets);
          for (const request of JSON.parse(options.body).requests) {
            if (request.addSheet)
              next.push({ properties: request.addSheet.properties, values: [] });
            if (request.appendDimension)
              next.find(
                (s) => s.properties.sheetId === request.appendDimension.sheetId,
              ).properties.gridProperties.rowCount += request.appendDimension.length;
            if (request.updateCells) {
              const update = request.updateCells;
              const id = (update.start ?? update.range).sheetId;
              const sheet = next.find((s) => s.properties.sheetId === id);
              sheet.values = update.rows.map((row) =>
                row.values.map((v) => v.userEnteredValue.stringValue),
              );
            }
          }
          sheets = next;
          return {};
        }
        if (url.pathname.endsWith('/values:batchGet'))
          return {
            valueRanges: url.searchParams.getAll('ranges').map((range) => ({
              values: sheets.find((s) => s.properties.title === range.split("'")[1]).values,
            })),
          };
        return { sheets: sheets.map(({ properties }) => ({ properties })) };
      }
      if (url.pathname.startsWith('/upload/')) {
        const boundary = options.headers['Content-Type'].split('boundary=')[1];
        const parts = options.body.toString('binary').split(`--${boundary}`);
        const meta = JSON.parse(parts[1].split('\r\n\r\n')[1].trim());
        const bytes = Buffer.from(parts[2].slice(parts[2].indexOf('\r\n\r\n') + 4, -2), 'binary');
        const id = `TEST-FILE-${files.size + 1}`;
        files.set(id, { ...meta, id, size: String(bytes.length), bytes });
        return { id };
      }
      if (url.searchParams.has('q')) {
        const q = url.searchParams.get('q');
        if (q.includes("name='Evidencias'")) return { files: [{ id: 'TEST-EVIDENCES' }] };
        const evidenceId = q.match(/key='evidence' and value='([^']+)'/)[1];
        return {
          files: [...files.values()]
            .filter((f) => f.appProperties.evidence === evidenceId)
            .map(({ id }) => ({ id })),
        };
      }
      const id = url.pathname.split('/').at(-1);
      if (id === 'TEST-EVIDENCES') return { parents: ['TEST-ROOT'] };
      const file = files.get(id);
      if (!file) throw new Error('MISSING TEST FILE');
      return options.binary ? new Response(file.bytes) : file;
    },
  };
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService(memory);
  return {
    google,
    repository: createGoogleRepository({ ...config, ...options }, google),
    memory,
    app,
    files,
    calls,
    sheets: () => sheets,
    fail: () => {
      failNextWrite = true;
    },
  };
}
const session = { write: true };

test('Sheets preserves original quantity values and separate units without changing historical inline quantities', async () => {
  const f = fixture();
  await f.repository.prepare(session);
  const draft = f.app.createDraft('pemp-equipment');
  Object.assign(draft.data, {
    capacity: '1000',
    capacityUnit: 'lb',
    height: '60',
    heightUnit: 'ft',
  });
  await f.repository.save(session, { record: draft, wizard, expectedRevision: 0 });
  let loaded = await f.repository.load(session);
  assert.deepEqual(loaded.records[0].data, draft.data);
  const old = f.app.createDraft('pemp-equipment');
  Object.assign(old.data, { capacity: '453.5 kg.', height: '18 m.' });
  await f.repository.save(session, { record: old, wizard, expectedRevision: 0 });
  loaded = await f.repository.load(session);
  assert.deepEqual(loaded.records.find((r) => r.id === old.id).data, old.data);
  assert.equal(loaded.records.find((r) => r.id === old.id).data.capacityUnit, undefined);
});

test('Sheets schema preparation is idempotent, preserves unrelated tabs, stores normalized data and restores it', async () => {
  const f = fixture();
  await f.repository.prepare(session);
  await f.repository.prepare(session);
  assert.equal(f.sheets().length, 11);
  assert.deepEqual(f.sheets()[0].values, [['DATOS AJENOS AL PORTAL']]);
  const draft = f.app.createDraft('pemp-equipment');
  f.app.updateData(draft.id, { company: '=IMPORTXML("https://example.invalid")' });
  const record = f.app.getRecord(draft.id);
  await f.repository.save(session, { record, wizard, relations: [], expectedRevision: 0 });
  const restored = await f.repository.load(session);
  assert.deepEqual(restored.records, JSON.parse(JSON.stringify([record])));
  assert.equal(restored.revisions[record.id], 1);
  assert.deepEqual(restored.wizards[record.id], wizard);
  const requests = JSON.parse(
    f.calls.filter((c) => c.raw.endsWith(':batchUpdate')).at(-1).options.body,
  ).requests;
  assert.ok(
    requests.every((r) =>
      r.updateCells.rows.every((row) =>
        row.values.every((v) => 'stringValue' in v.userEnteredValue),
      ),
    ),
  );
  assert.equal(restored.records[0].data.company[0], '='); // literal string, never a Sheets formula
});

test('parallel saves detect stale revisions, response-loss retries are idempotent, failures preserve remote data', async () => {
  const f = fixture();
  const record = f.app.createDraft('pemp-operator');
  const input = { record, wizard, relations: [], expectedRevision: 0 };
  await f.repository.save(session, input);
  assert.equal((await f.repository.save(session, input)).revision, 1);
  f.app.updateData(record.id, { name: 'DATOS DE DEMOSTRACIÓN — TEST' });
  const next = f.app.getRecord(record.id);
  const a = f.repository.save(session, { record: next, wizard, expectedRevision: 1 });
  const other = structuredClone(next);
  other.data.name = 'OTRA PESTAÑA';
  const b = f.repository.save(session, { record: other, wizard, expectedRevision: 1 });
  const results = await Promise.allSettled([a, b]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].reason.status, 409);
  f.fail();
  const changed = structuredClone(next);
  changed.data.company = 'TEST';
  changed.version++;
  await assert.rejects(
    f.repository.save(session, { record: changed, wizard, expectedRevision: 2 }),
    /TEST NETWORK/,
  );
  assert.deepEqual((await f.repository.load(session)).records[0], JSON.parse(JSON.stringify(next)));
});

test('persisted evidence retains Drive ownership, binary, versions and archives; foreign files and approvals fail closed', async () => {
  const f = fixture();
  const draft = f.app.createDraft('pemp-equipment');
  f.app.updateResponse(draft.id, 'PEMP-EQ-II-02', {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  const req = f.app.getRecord(draft.id).requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-II-02');
  const file = new File(['%PDF-1.4\nDATOS DE DEMOSTRACIÓN'], 'test.pdf', {
    type: 'application/pdf',
  });
  await f.app.attachEvidence(draft.id, req.id, req.evidence[0].id, file);
  let record = structuredClone(f.app.getRecord(draft.id));
  const evidence = await f.repository.upload(session, record, record.evidence[0].archivoId, file);
  record.evidence[0] = evidence;
  // Same evidence identity retry finds the same Drive file rather than uploading again.
  const original = f.app.getRecord(draft.id);
  assert.equal(
    (await f.repository.upload(session, original, evidence.archivoId, file)).externalFileId,
    evidence.externalFileId,
  );
  assert.equal(f.files.size, 1);
  await f.repository.save(session, { record, wizard, expectedRevision: 0 });
  const binary = await f.repository.download(session, evidence.archivoId);
  assert.equal(binary.bytes.toString(), '%PDF-1.4\nDATOS DE DEMOSTRACIÓN');
  const archived = structuredClone(record);
  archived.evidence[0].archived = true;
  archived.responses[req.id].answer = 'No cumple';
  archived.version++;
  await f.repository.save(session, { record: archived, wizard, expectedRevision: 1 });
  assert.equal((await f.repository.load(session)).records[0].evidence[0].archived, true);
  assert.equal(f.files.size, 1); // no physical deletion of historical evidence
  f.files.get(evidence.externalFileId).appProperties.root = 'OTHER-ROOT';
  await assert.rejects(f.repository.download(session, evidence.archivoId), /pertenece/);
  const official = structuredClone(record);
  official.status = 'Acreditado';
  assert.throws(() => validateDraft(official), /sin aprobación oficial|oficial incompleta/);
  const altered = structuredClone(archived);
  altered.history[0].action = 'ALTERADO';
  await assert.rejects(
    f.repository.save(session, { record: altered, wizard, expectedRevision: 2 }),
    /historial/,
  );
  await assert.rejects(
    f.repository.save({ write: false }, { record, wizard, expectedRevision: 0 }),
    /permisos/,
  );
  assert.throws(() => checkSignature(file, Buffer.from('MALWARE')), /contenido/);
});

test('same equipment may have independent dossiers without overwriting history; tampered headers remain blocked', async () => {
  const f = fixture();
  const a = f.app.createDraft('pemp-equipment');
  f.app.updateData(a.id, { brand: 'Marca', model: 'Modelo', serial: 'TEST-01' });
  await f.repository.save(session, { record: f.app.getRecord(a.id), wizard, expectedRevision: 0 });
  const b = f.app.createDraft('pemp-equipment');
  f.app.updateData(b.id, { brand: ' marca ', model: 'MODELO', serial: 'test-01' });
  await f.repository.save(session, { record: f.app.getRecord(b.id), wizard, expectedRevision: 0 });
  const saved = await f.repository.load(session);
  assert.equal(saved.records.length, 2);
  assert.deepEqual(saved.records.find((r) => r.id === a.id).data, f.app.getRecord(a.id).data);
  f.sheets().find((s) => s.properties.title === 'TEA_Expedientes').values[0][0] = 'ALTERADO';
  await assert.rejects(f.repository.load(session), /columnas/);
  await assert.rejects(f.repository.prepare(session), /columnas/);
});

test('pilot review persists its full cycle, migrates old tabs, protects fields and enforces server actor', async () => {
  const f = fixture();
  await f.repository.prepare(session);
  // Simulate the seven original reserved tabs: the additive upgrade must preserve them.
  f.sheets().splice(
    f.sheets().findIndex((s) => s.properties.title === 'TEA_Revision'),
    2,
  );
  assert.equal((await f.repository.load(session)).records.length, 0);
  const draft = f.app.createDraft('pemp-operator');
  for (const field of fieldsFor(draft.type))
    draft.data[field.key] =
      field.options?.[0] ?? (field.type === 'date' ? '2026-01-01' : 'DATOS DE DEMOSTRACIÓN');
  draft.data.company = 'SERVIMARSA';
  draft.data.identity = '12345678';
  draft.data.certificateExpiry = '2099-12-31';
  const requirement = draft.requirementsSnapshot[0];
  f.app.updateResponse(draft.id, requirement.id, {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  const file = new File(['%PDF-1.4\nDEMO'], 'test.pdf', { type: 'application/pdf' });
  await f.app.attachEvidence(draft.id, requirement.id, requirement.evidence[0].id, file);
  const record = structuredClone(f.app.getRecord(draft.id));
  record.evidence[0] = await f.repository.upload(
    session,
    record,
    record.evidence[0].archivoId,
    file,
  );
  await f.repository.save(session, { record, wizard, expectedRevision: 0 });
  assert.equal(f.sheets().length, 11);
  const actor = {
    subject: 'TEST-OWNER',
    name: 'DATOS DE DEMOSTRACIÓN',
    email: 'reviewer@example.test',
    canReviewPilot: true,
    allowSelfReviewPilot: true,
  };
  const owner = { ...session, actor };
  const op = (action, extra = {}) => ({ id: crypto.randomUUID(), action, ...extra });
  const present = op('presentar');
  let result = await f.repository.review(owner, {
    id: record.id,
    command: present,
    expectedRevision: 1,
  });
  assert.equal(result.record.status, 'Presentado');
  assert.equal(
    (await f.repository.review(owner, { id: record.id, command: present, expectedRevision: 1 }))
      .revision,
    result.revision,
  );
  await assert.rejects(
    f.repository.save(owner, { record: result.record, wizard, expectedRevision: result.revision }),
    /bloqueado/,
  );
  await assert.rejects(
    f.repository.upload(owner, record, record.evidence[0].archivoId, file),
    /bloqueado/,
  );
  await assert.rejects(
    f.repository.review(
      { ...owner, actor: { ...actor, canReviewPilot: false } },
      {
        id: record.id,
        command: op('iniciar-revision'),
        expectedRevision: result.revision,
        actor: { canReviewPilot: true },
      },
    ),
    /autorizada/,
  );
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('iniciar-revision'),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('observar', { text: 'Revisar alcance documental', requirementId: requirement.id }),
    expectedRevision: result.revision,
  });
  const observationId = result.record.observations[0].id;
  const forged = structuredClone(result.record);
  forged.observations[0].resolved = true;
  await assert.rejects(
    f.repository.save(owner, { record: forged, wizard, expectedRevision: result.revision }),
    /solo se modifican/,
  );
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('responder', { observationId, text: 'Alcance revisado y datos corregidos' }),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('presentar'),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('iniciar-revision'),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('resolver', { observationId, text: 'La corrección fue comprobada' }),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('conformidad-documental', { text: 'Conformidad documental del piloto' }),
    expectedRevision: result.revision,
  });
  const restored = (await f.repository.load(session)).records[0];
  assert.deepEqual(restored, JSON.parse(JSON.stringify(result.record)));
  assert.equal(restored.status, 'Conforme documentalmente');
  assert.equal(restored.submittedSnapshots.length, 2);
  assert.equal(restored.workflow.events.length, 8);
  assert.deepEqual(restored.reviews, []);
  assert.equal(restored.validity, undefined);
  assert.equal(f.sheets().find((s) => s.properties.title === 'TEA_Revision').values.length, 9);
  assert.equal(
    f.sheets().find((s) => s.properties.title === 'TEA_Presentaciones').values.length,
    3,
  );
  await assert.rejects(
    f.repository.review(owner, {
      id: record.id,
      command: op('aprobar'),
      expectedRevision: result.revision,
    }),
    /oficial/,
  );
});

async function presentedEquipment(f, owner, actor) {
  const record = f.app.createDraft('pemp-equipment');
  for (const field of fieldsFor(record.type))
    record.data[field.key] =
      field.options?.[0] ?? (field.type === 'number' ? '10' : 'DATOS DE DEMOSTRACIÓN');
  record.data.company = 'SERVIMARSA';
  record.data.identity = '12345678';
  for (const requirement of record.requirementsSnapshot) {
    record.responses[requirement.id] = {
      answer: 'Cumple',
      justification: '',
      extra: requirement.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
      ...(requirement.personalSystem
        ? { systemConfiguration: 'restraint', declarationAccepted: true }
        : {}),
    };
    for (const slot of evidenceSlots(requirement, record.responses[requirement.id], record)) {
      const image = slot.format === 'image';
      const file = new File(
        [image ? Buffer.from([255, 216, 255, 224, 0, 0, 1, 2]) : Buffer.from('%PDF-1.7 TEST')],
        image ? 'demo.jpg' : 'demo.pdf',
        { type: image ? 'image/jpeg' : 'application/pdf' },
      );
      const evidence = {
        expedienteId: record.id,
        requisitoId: requirement.id,
        slotId: slot.id,
        archivoId: crypto.randomUUID(),
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        uploadedBy: actor.subject,
        uploadedAt: new Date().toISOString(),
        storageProvider: 'memory',
        version: 1,
        archived: false,
      };
      record.evidence.push(evidence);
      Object.assign(evidence, await f.repository.upload(owner, record, evidence.archivoId, file));
    }
  }
  let result = await f.repository.save(owner, { record, wizard, expectedRevision: 0 });
  const op = (action, text = 'Todos los requisitos y evidencias fueron revisados') => ({
    id: crypto.randomUUID(),
    action,
    text,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('presentar'),
    expectedRevision: result.revision,
  });
  result = await f.repository.review(owner, {
    id: record.id,
    command: op('iniciar-revision'),
    expectedRevision: result.revision,
  });
  return { record, result, op };
}

test('equipment issuance uses server registry, validates real Drive binaries and recovers a failed Sheets projection without duplicate code', async () => {
  const registry = createCertificateRegistry(':memory:');
  try {
    const f = fixture({ certificateRegistry: registry });
    const actor = {
      subject: 'TEST-OWNER',
      name: 'REVISOR DEMOSTRACIÓN',
      email: 'qa@example.test',
      canReviewPilot: true,
      allowSelfReviewPilot: true,
      canAccreditEquipment: true,
    };
    const owner = { ...session, actor };
    const presented = await presentedEquipment(f, owner, actor);
    const { record, op } = presented;
    let result = presented.result;
    const approve = op('acreditar-equipo');
    const revision = result.revision;
    await assert.rejects(
      f.repository.review(
        { ...owner, actor: { ...actor, canAccreditEquipment: false } },
        { id: record.id, command: approve, expectedRevision: revision },
      ),
      /permiso/,
    );
    const remote = f.files.get(record.evidence[0].externalFileId);
    const original = remote.bytes;
    remote.bytes = Buffer.from('CHANGED BINARY');
    await assert.rejects(
      f.repository.review(owner, { id: record.id, command: approve, expectedRevision: revision }),
      /modificada/,
    );
    remote.bytes = original;
    f.fail();
    await assert.rejects(
      f.repository.review(owner, { id: record.id, command: approve, expectedRevision: revision }),
      /quedaron registrados/,
    );
    const recovered = (await f.repository.load(owner)).records[0];
    assert.equal(recovered.status, 'Acreditado');
    assert.ok(registry.get(record.id).bytes.length > 1000);
    result = await f.repository.review(owner, {
      id: record.id,
      command: approve,
      expectedRevision: revision,
    });
    assert.equal(result.record.code, recovered.code);
    const retry = await f.repository.review(owner, {
      id: record.id,
      command: approve,
      expectedRevision: revision,
    });
    assert.equal(retry.revision, result.revision);
    assert.equal(registry.records().length, 1);
    const restored = (await f.repository.load(owner)).records[0];
    assert.deepEqual(restored, result.record);
    await assert.rejects(
      f.repository.save(owner, { record: restored, wizard, expectedRevision: result.revision }),
      /bloqueado/,
    );
  } finally {
    registry.close();
  }
});

test('single-issuer gate blocks new codes before allocation and reconciles every issuance with Sheets', async () => {
  const registry = createCertificateRegistry(':memory:');
  try {
    let allow = false;
    const seen = [];
    const certificateGate = {
      assertCanIssue(projection) {
        seen.push(projection);
        if (!allow) throw new PortalError(503, 'No se puede emitir en este equipo. PRUEBA');
      },
      status: () => ({ message: 'PRUEBA' }),
    };
    const f = fixture({ certificateRegistry: registry, certificateGate });
    const actor = {
      subject: 'TEST-OWNER',
      name: 'REVISOR DEMOSTRACIÓN',
      email: 'qa@example.test',
      canReviewPilot: true,
      allowSelfReviewPilot: true,
      canAccreditEquipment: true,
    };
    const owner = { ...session, actor };
    const { record, result, op } = await presentedEquipment(f, owner, actor);
    const approve = op('acreditar-equipo');
    await assert.rejects(
      f.repository.review(owner, {
        id: record.id,
        command: approve,
        expectedRevision: result.revision,
      }),
      (error) => error.status === 503 && /No se puede emitir/.test(error.message),
    );
    assert.equal(registry.records().length, 0);
    assert.equal((await f.repository.load(owner)).records[0].status, 'En revisión humana');
    assert.ok(seen[0].some((p) => p.id === record.id && !p.code));
    allow = true;
    const issued = await f.repository.review(owner, {
      id: record.id,
      command: approve,
      expectedRevision: result.revision,
    });
    assert.equal(issued.record.code, registry.get(record.id).record.code);
    const calls = seen.length;
    await f.repository.review(owner, {
      id: record.id,
      command: approve,
      expectedRevision: result.revision,
    });
    assert.equal(seen.length, calls, 'idempotent retry does not allocate nor re-run the gate');
  } finally {
    registry.close();
  }
});

test('contractor catalog imports both sites once, merges assignments, preserves Sheets data and rejects mismatched site or id', async () => {
  const f = fixture();
  const initial = await f.repository.companies(session);
  assert.equal(initial.persisted, false);
  assert.equal(initial.companies.length, 54);
  assert.equal(initial.companies.filter((c) => c.sites.includes('Lima')).length, 41);
  assert.equal(initial.companies.filter((c) => c.sites.includes('Junín')).length, 24);
  await f.repository.prepareCompanies(session);
  await f.repository.prepareCompanies(session);
  assert.equal(f.sheets().filter((s) => s.properties.title === 'TEA_Empresas').length, 1);
  await Promise.all([
    f.repository.addCompany(session, { name: 'EMPRESA DE PRUEBA', sites: ['Lima'] }),
    f.repository.addCompany(session, { name: 'EMPRESA DE PRUEBA', sites: ['Junín'] }),
  ]);
  const catalog = await f.repository.companies(session);
  assert.equal(catalog.companies.length, 55);
  assert.deepEqual(catalog.companies.find((c) => c.name === 'EMPRESA DE PRUEBA').sites, [
    'Lima',
    'Junín',
  ]);
  assert.deepEqual(f.sheets()[0].values, [['DATOS AJENOS AL PORTAL']]);
  const record = f.app.createDraft('pemp-equipment');
  const company = initialContractors.find((c) => c.name === 'ADECCO INDUSTRIAL & LOGISTICS');
  record.data = { company: company.name, companyId: company.id, site: 'Junín' };
  await assert.rejects(
    f.repository.save(session, { record, wizard, expectedRevision: 0 }),
    /no pertenece/,
  );
  record.data.site = 'Lima';
  record.data.companyId = 'FORGED';
  await assert.rejects(
    f.repository.save(session, { record, wizard, expectedRevision: 0 }),
    /no pertenece/,
  );
  record.data.companyId = company.id;
  await f.repository.save(session, { record, wizard, expectedRevision: 0 });
  assert.equal((await f.repository.load(session)).records[0].data.companyId, company.id);
  const sheet = f.sheets().find((s) => s.properties.title === 'TEA_Empresas');
  sheet.values[0][0] = 'ALTERED';
  await assert.rejects(
    f.repository.addCompany(session, { name: 'OTRA EMPRESA', sites: ['Lima'] }),
    /columnas/,
  );
  assert.equal(sheet.values[0][0], 'ALTERED');
});

// Altina uses these same fake Sheets/Drive adapters, never real owner files or credentials.
const altinaActor = {
  subject: 'ALTINA-TEST-OWNER',
  name: 'REVISOR DE DEMOSTRACIÓN',
  email: 'altina@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
};
const altinaOwner = { write: true, actor: altinaActor };
const altinaCommand = (action, extra = {}) => ({ id: crypto.randomUUID(), action, ...extra });
async function altinaFixture(enabled = true, files = true, material = {}, options = {}) {
  const f = fixture(options);
  const record = f.app.createDraft(options.testRecordType ?? 'pemp-equipment');
  if (!options.testV2) {
    record.requirementsVersion = equipmentRequirementsV1.id;
    record.requirementsSnapshot = structuredClone(equipmentRequirementsV1.requirements);
  }
  for (const field of fieldsFor(record.type))
    record.data[field.key] =
      field.options?.[0] ??
      (field.type === 'number'
        ? '10'
        : field.type === 'date'
          ? '2026-11-07'
          : 'DATOS DE DEMOSTRACIÓN');
  Object.assign(record.data, {
    company: 'SERVIMARSA',
    identity: '12345678',
    brand: 'JLG',
    model: '450AJ',
    serial: '000123-O',
  });
  for (const requirement of record.requirementsSnapshot) {
    record.responses[requirement.id] = {
      answer: 'Cumple',
      justification: '',
      extra: requirement.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
      ...(requirement.personalSystem
        ? options.testAlternative
          ? {
              answer: 'Solución alternativa o excepción técnica',
              alternativeDescription: 'Sistema propuesto de prueba',
              justification: 'Justificación técnica de prueba',
              declarationAccepted: true,
            }
          : { systemConfiguration: 'restraint', declarationAccepted: true }
        : {}),
    };
    if (
      files &&
      (options.testV2 ||
        ['PEMP-EQ-II-01', 'PEMP-EQ-II-02', 'PEMP-EQ-II-06'].includes(requirement.id))
    )
      for (const slot of evidenceSlots(requirement, record.responses[requirement.id], record)) {
        const image = slot.format === 'image';
        const file = new File(
          [material[slot.id] ?? (image ? photoJpeg() : textPdf())],
          image ? 'demo.jpg' : 'demo.pdf',
          {
            type: image ? 'image/jpeg' : 'application/pdf',
          },
        );
        const evidence = {
          expedienteId: record.id,
          requisitoId: requirement.id,
          slotId: slot.id,
          archivoId: crypto.randomUUID(),
          filename: file.name,
          mimeType: file.type,
          size: file.size,
          uploadedBy: altinaActor.subject,
          uploadedAt: new Date().toISOString(),
          storageProvider: 'memory',
          version: 1,
          archived: false,
        };
        record.evidence.push(evidence);
        Object.assign(
          evidence,
          await f.repository.upload(altinaOwner, record, evidence.archivoId, file),
        );
      }
  }
  await options.beforePresent?.(f, record);
  await f.repository.save(altinaOwner, { record, wizard, expectedRevision: 0 });
  await f.repository.setAltinaConfig(altinaOwner, enabled);
  const present = altinaCommand('presentar');
  const submitted = await f.repository.review(altinaOwner, {
    id: record.id,
    command: present,
    expectedRevision: 1,
  });
  return { ...f, id: record.id, present, submitted };
}
async function altinaAction(f, command) {
  const state = await f.repository.load(altinaOwner);
  return f.repository.review(altinaOwner, {
    id: f.id,
    expectedRevision: state.revisions[f.id],
    command,
  });
}
async function finishAltina(f, scenario = 'conforme', timeoutMs = 2000, inspectCalls) {
  const { MockAltinaProvider, createAltinaExecutor } = await import('../server/altina.mjs');
  const errors = [];
  const provider = new MockAltinaProvider({ scenario, delayMs: 1 });
  if (inspectCalls) {
    const inspect = provider.inspect.bind(provider);
    provider.inspect = (input, signal) => {
      inspectCalls.push(input.evaluator.requirementId);
      return inspect(input, signal);
    };
  }
  const executor = createAltinaExecutor(f.repository, provider, {
    timeoutMs,
    intervalMs: 100000,
    onError: (e) => errors.push(e),
  });
  executor.wake(altinaOwner);
  let state;
  for (let i = 0; i < 200; i++) {
    state = await f.repository.load(altinaOwner);
    if (!state.altinaRuns.some((r) => ['Pendiente', 'Procesando'].includes(r.state))) break;
    await new Promise((resolve) => setTimeout(resolve, 3));
  }
  executor.stop();
  assert.deepEqual(errors, []);
  assert.ok(state.altinaRuns.every((r) => !['Pendiente', 'Procesando'].includes(r.state)));
  return state;
}
test('Altina disabled persists a non-execution; enabled presentation and job are atomic and duplicate submission is idempotent', async () => {
  const disabled = await altinaFixture(false);
  assert.equal(disabled.submitted.record.status, 'Presentado');
  assert.equal(disabled.submitted.altinaRuns[0].state, 'No ejecutada por configuración');
  const reviewing = await altinaAction(disabled, altinaCommand('iniciar-revision'));
  assert.equal(reviewing.record.status, 'En revisión humana');
  const f = await altinaFixture();
  assert.equal(f.submitted.record.status, 'En prevalidación');
  assert.equal(f.submitted.altinaRuns[0].state, 'Pendiente');
  await assert.rejects(altinaAction(f, altinaCommand('iniciar-revision')), /Espera el resultado/);
  const repeat = await f.repository.review(altinaOwner, {
    id: f.id,
    command: f.present,
    expectedRevision: 1,
  });
  assert.equal(repeat.altinaRuns.length, 1);
  assert.equal(repeat.revision, f.submitted.revision);
  await assert.rejects(
    f.repository.setAltinaConfig(
      { ...altinaOwner, actor: { ...altinaActor, canReviewPilot: false } },
      false,
    ),
    /administrador/,
  );
  assert.equal((await f.repository.altinaConfig(altinaOwner)).enabled, true);
  const core = f.sheets().find((s) => s.properties.title === 'TEA_Expedientes').values[1][6];
  assert.ok(!core.includes('results'));
  assert.ok(!core.includes('Prevalidación conforme'));
});
for (const [scenario, outcome] of [
  ['conforme', 'Prevalidación conforme'],
  ['observaciones', 'Prevalidación con observaciones'],
  ['subsanacion', 'Subsanación requerida'],
  ['insuficiente', 'Información insuficiente'],
  ['falla', null],
  ['timeout', null],
]) {
  test(`Altina Mock ${scenario}: persists recoverable per-requirement outcome without human accreditation`, async () => {
    const f = await altinaFixture();
    const state = await finishAltina(f, scenario, scenario === 'timeout' ? 100 : 2000);
    const run = state.altinaRuns[0],
      record = state.records[0];
    assert.equal(run.outcome, outcome);
    assert.equal(run.state, outcome ? 'Completada' : 'Fallida');
    assert.equal(run.provider.simulated, true);
    assert.equal(run.consumption, null);
    assert.equal(run.presentationId, record.submittedSnapshots[0].id);
    assert.equal(run.expedienteVersion, record.version);
    assert.equal(record.status, scenario === 'conforme' ? 'Presentado' : 'En prevalidación');
    assert.equal(record.code, undefined);
    assert.equal(record.validity, undefined);
    assert.deepEqual(record.observations, []);
    assert.ok(!record.workflow.events.some((e) => e.command.action === 'iniciar-revision'));
    if (outcome) {
      assert.equal(run.results.length, 3);
      assert.ok(run.results.every((r) => r.evidence.every((e) => e.analyzed === false)));
    } else {
      assert.equal(run.error.code, scenario === 'timeout' ? 'TIMEOUT' : 'PROVIDER_ERROR');
    }
    if (scenario === 'falla') {
      const bypass = await altinaAction(
        f,
        altinaCommand('continuar-revision-humana', { runId: run.id }),
      );
      assert.equal(bypass.record.status, 'Presentado');
    }
    if (scenario === 'conforme')
      assert.equal(
        (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
        'En revisión humana',
      );
  });
}
test('Altina findings can return to a preserved draft, submit a new version, bypass with audit, and start human review explicitly', async () => {
  const f = await altinaFixture();
  let state = await finishAltina(f, 'observaciones');
  const oldRun = structuredClone(state.altinaRuns[0]);
  let result = await altinaAction(f, altinaCommand('corregir-altina', { runId: oldRun.id }));
  assert.equal(result.record.status, 'Borrador');
  assert.equal(result.record.submittedSnapshots.length, 1);
  const corrected = structuredClone(result.record);
  corrected.data.model = 'NUEVO MODELO';
  corrected.version++;
  corrected.updatedAt = new Date().toISOString();
  await f.repository.save(altinaOwner, {
    record: corrected,
    wizard,
    expectedRevision: result.revision,
  });
  f.fail();
  await assert.rejects(altinaAction(f, altinaCommand('presentar')), /NETWORK/);
  const failedSave = await f.repository.load(altinaOwner);
  assert.equal(failedSave.records[0].status, 'Borrador');
  assert.equal(failedSave.altinaRuns.length, 1);
  result = await altinaAction(f, altinaCommand('presentar'));
  assert.equal(result.record.submittedSnapshots.length, 2);
  assert.equal(result.altinaRuns.length, 2);
  state = await finishAltina(f, 'subsanacion');
  assert.deepEqual(
    state.altinaRuns.find((r) => r.id === oldRun.id),
    oldRun,
  );
  const active = state.altinaRuns.find((r) => r.id === state.records[0].workflow.altinaRunId);
  await assert.rejects(
    altinaAction(f, altinaCommand('continuar-revision-humana', { runId: oldRun.id })),
    /ya no corresponde/,
  );
  const bypass = altinaCommand('continuar-revision-humana', { runId: active.id });
  result = await altinaAction(f, bypass);
  assert.equal(result.record.status, 'Presentado');
  assert.equal(result.record.workflow.events.at(-1).command.runId, active.id);
  assert.equal(result.record.workflow.events.at(-1).actor.subject, altinaActor.subject);
  assert.equal(result.record.workflow.events.at(-1).contentVersion, corrected.version);
  assert.equal((await altinaAction(f, bypass)).revision, result.revision);
  assert.equal(
    (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
    'En revisión humana',
  );
});
test('Altina technical failure can retry as a new attempt, preserves failed result, and interrupted processing recovers after backend restart', async () => {
  const f = await altinaFixture();
  let state = await finishAltina(f, 'falla');
  const failed = structuredClone(state.altinaRuns[0]);
  const command = altinaCommand('reintentar-altina', { runId: failed.id });
  let result = await altinaAction(f, command);
  assert.equal(result.altinaRuns.length, 2);
  assert.equal((await altinaAction(f, command)).altinaRuns.length, 2);
  const job = await f.repository.claimAltina(altinaOwner);
  assert.equal(job.run.state, 'Procesando');
  await f.repository.recoverAltina(altinaOwner);
  state = await f.repository.load(altinaOwner);
  const interrupted = state.altinaRuns.find((r) => r.id === job.run.id);
  assert.equal(interrupted.error.code, 'INTERRUPTED');
  assert.equal(interrupted.outcome, null);
  await f.repository.updateAltina(altinaOwner, job.run.id, {
    state: 'Completada',
    outcome: 'Prevalidación conforme',
  });
  assert.deepEqual(
    (await f.repository.load(altinaOwner)).altinaRuns.find((r) => r.id === job.run.id),
    interrupted,
  );
  result = await altinaAction(f, altinaCommand('reintentar-altina', { runId: interrupted.id }));
  state = await finishAltina(f);
  assert.equal(state.records[0].status, 'Presentado');
  assert.deepEqual(
    state.altinaRuns.find((r) => r.id === failed.id),
    failed,
  );
});
test('Altina missing required material requires correction even in Mock conforme, and failed Sheets writes cannot falsely complete a job', async () => {
  const f = await altinaFixture(true, false);
  const skipped = [];
  let state = await finishAltina(f, 'conforme', 2000, skipped);
  assert.equal(skipped.length, 0);
  assert.equal(state.altinaRuns[0].outcome, 'Subsanación requerida');
  const jobFixture = await altinaFixture();
  const job = await jobFixture.repository.claimAltina(altinaOwner);
  jobFixture.fail();
  await assert.rejects(
    jobFixture.repository.updateAltina(altinaOwner, job.run.id, {
      state: 'Completada',
      outcome: 'Prevalidación conforme',
      results: [],
    }),
    /NETWORK/,
  );
  state = await jobFixture.repository.load(altinaOwner);
  assert.equal(state.altinaRuns[0].state, 'Procesando');
  assert.equal(state.records[0].status, 'En prevalidación');
  const evidenceId = job.snapshot.evidence[0].archivoId;
  assert.ok(
    (await jobFixture.repository.readAltinaEvidence(altinaOwner, job.run.id, evidenceId)).length >
      0,
  );
  const file = jobFixture.files.get(job.snapshot.evidence[0].externalFileId);
  file.bytes = Buffer.from('MODIFICADO');
  await assert.rejects(
    jobFixture.repository.readAltinaEvidence(altinaOwner, job.run.id, evidenceId),
    /modificada/,
  );
  await assert.rejects(
    jobFixture.repository.readAltinaEvidence(altinaOwner, job.run.id, crypto.randomUUID()),
    /presentación/,
  );
});

async function assertNoAltinaWork(f) {
  const { MockAltinaProvider, createAltinaExecutor } = await import('../server/altina.mjs');
  const provider = new MockAltinaProvider({ delayMs: 0 });
  let providerCalls = 0;
  provider.inspect = async () => {
    providerCalls++;
    throw new Error('Altina must not execute in this branch');
  };
  let resolveClaim;
  const claimed = new Promise((resolve) => {
    resolveClaim = resolve;
  });
  const executor = createAltinaExecutor(
    {
      ...f.repository,
      claimAltina: async (owner) => {
        const job = await f.repository.claimAltina(owner);
        resolveClaim(job);
        return job;
      },
    },
    provider,
    { intervalMs: 100000 },
  );
  try {
    executor.wake(altinaOwner);
    assert.equal(await claimed, undefined);
    assert.equal(providerCalls, 0);
  } finally {
    executor.stop();
  }
}

for (const scenario of ['observaciones', 'subsanacion', 'insuficiente']) {
  test(`Altina ${scenario}: CORREGIR preserves history and evidence; application edit versions and reruns the new snapshot`, async () => {
    const f = await altinaFixture();
    const before = await finishAltina(f, scenario);
    const oldRun = structuredClone(before.altinaRuns[0]);
    const oldRecord = structuredClone(before.records[0]);
    const remoteFiles = structuredClone([...f.files]);
    const corrected = await altinaAction(f, altinaCommand('corregir-altina', { runId: oldRun.id }));
    assert.equal(corrected.record.status, 'Borrador');
    assert.deepEqual(corrected.record.submittedSnapshots, oldRecord.submittedSnapshots);
    assert.deepEqual(corrected.record.evidence, oldRecord.evidence);
    assert.deepEqual(
      corrected.record.history.slice(0, oldRecord.history.length),
      oldRecord.history,
    );
    assert.equal(corrected.record.version, oldRecord.version);
    f.memory.store.save(corrected.record);
    f.app.updateData(f.id, { ...corrected.record.data, model: 'MODELO CORREGIDO' });
    const edited = f.app.getRecord(f.id);
    assert.equal(edited.version, oldRecord.version + 1);
    await f.repository.save(altinaOwner, {
      record: edited,
      wizard,
      expectedRevision: corrected.revision,
    });
    const submitted = await altinaAction(f, altinaCommand('presentar'));
    assert.equal(submitted.record.status, 'En prevalidación');
    assert.equal(submitted.record.version, edited.version);
    assert.equal(
      submitted.record.submittedSnapshots.length,
      oldRecord.submittedSnapshots.length + 1,
    );
    const newId = submitted.record.workflow.altinaRunId;
    assert.notEqual(newId, oldRun.id);
    const finished = await finishAltina(f);
    const nextRun = finished.altinaRuns.find((r) => r.id === newId);
    assert.equal(nextRun.state, 'Completada');
    assert.equal(nextRun.outcome, 'Prevalidación conforme');
    assert.equal(nextRun.expedienteVersion, edited.version);
    assert.notEqual(nextRun.presentationId, oldRun.presentationId);
    assert.deepEqual(
      finished.altinaRuns.find((r) => r.id === oldRun.id),
      oldRun,
    );
    assert.deepEqual(structuredClone([...f.files]), remoteFiles);
  });
  test(
    `Altina ${scenario}: CONTINUAR keeps findings, makes human review available and never reruns Altina`,
    { timeout: 2000 },
    async () => {
      const f = await altinaFixture();
      const before = await finishAltina(f, scenario);
      const runs = structuredClone(before.altinaRuns);
      const result = await altinaAction(
        f,
        altinaCommand('continuar-revision-humana', { runId: runs[0].id }),
      );
      assert.equal(result.record.status, 'Presentado');
      assert.ok(
        !result.record.workflow.events.some((e) => e.command.action === 'iniciar-revision'),
      );
      assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns, runs);
      await assertNoAltinaWork(f);
      const reviewing = await altinaAction(f, altinaCommand('iniciar-revision'));
      assert.equal(reviewing.record.status, 'En revisión humana');
      assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns, runs);
    },
  );
}
for (const scenario of ['falla', 'timeout']) {
  test(`Altina ${scenario}: REINTENTAR creates one new attempt and preserves the failed execution`, async () => {
    const f = await altinaFixture();
    const before = await finishAltina(f, scenario, scenario === 'timeout' ? 100 : 2000);
    const failed = structuredClone(before.altinaRuns[0]);
    assert.equal(failed.state, 'Fallida');
    assert.equal(failed.outcome, null);
    const command = altinaCommand('reintentar-altina', { runId: failed.id });
    const retried = await altinaAction(f, command);
    assert.equal(retried.record.status, 'En prevalidación');
    assert.equal(retried.altinaRuns.length, 2);
    const next = retried.altinaRuns.find((r) => r.id !== failed.id);
    assert.equal(next.previousRunId, failed.id);
    assert.equal(next.presentationId, failed.presentationId);
    assert.equal(next.expedienteVersion, failed.expedienteVersion);
    assert.equal((await altinaAction(f, command)).altinaRuns.length, 2);
    const completed = await finishAltina(f);
    assert.equal(
      completed.altinaRuns.find((r) => r.id === next.id).outcome,
      'Prevalidación conforme',
    );
    assert.deepEqual(
      completed.altinaRuns.find((r) => r.id === failed.id),
      failed,
    );
  });
  test(
    `Altina ${scenario}: CONTINUAR preserves technical failure and reaches human review without reprocessing`,
    { timeout: 2000 },
    async () => {
      const f = await altinaFixture();
      const before = await finishAltina(f, scenario, scenario === 'timeout' ? 100 : 2000);
      const runs = structuredClone(before.altinaRuns);
      const result = await altinaAction(
        f,
        altinaCommand('continuar-revision-humana', { runId: runs[0].id }),
      );
      assert.equal(result.record.status, 'Presentado');
      assert.deepEqual(result.altinaRuns, runs);
      await assertNoAltinaWork(f);
      assert.equal(
        (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
        'En revisión humana',
      );
      assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns, runs);
    },
  );
}
test(
  'Altina disabled: executor never invokes its provider and human review remains an explicit action',
  { timeout: 2000 },
  async () => {
    const f = await altinaFixture(false);
    const before = await f.repository.load(altinaOwner);
    assert.equal(before.records[0].status, 'Presentado');
    assert.equal(before.altinaRuns[0].state, 'No ejecutada por configuración');
    assert.equal(before.altinaRuns[0].outcome, null);
    assert.deepEqual(before.altinaRuns[0].results, []);
    await assertNoAltinaWork(f);
    const result = await altinaAction(f, altinaCommand('iniciar-revision'));
    assert.equal(result.record.status, 'En revisión humana');
    assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns, before.altinaRuns);
  },
);
test('Altina persistence: complete reports exist only in TEA_Altina; no SQLite registry, copied files or duplicate results are needed', async () => {
  // fixture() config intentionally has no certificateRegistry / SQLite storage adapter.
  const f = await altinaFixture();
  const filesBefore = structuredClone([...f.files]);
  const nonAltinaTables = ['TEA_Respuestas', 'TEA_Evidencias', 'TEA_Presentaciones'];
  const rowsBefore = Object.fromEntries(
    nonAltinaTables.map((name) => [
      name,
      structuredClone(f.sheets().find((s) => s.properties.title === name).values),
    ]),
  );
  const finished = await finishAltina(f, 'observaciones');
  const run = finished.altinaRuns[0];
  const rows = f
    .sheets()
    .find((s) => s.properties.title === 'TEA_Altina')
    .values.slice(1);
  assert.equal(rows.length, 1);
  assert.deepEqual(JSON.parse(rows[0][6]), run);
  for (const sheet of f.sheets().filter((s) => s.properties.title !== 'TEA_Altina')) {
    for (const row of sheet.values)
      for (const value of row) {
        assert.ok(!value.includes('"results":'), `Report copied into ${sheet.properties.title}`);
        assert.ok(!value.includes('"findings":'), `Findings copied into ${sheet.properties.title}`);
      }
  }
  for (const name of nonAltinaTables)
    assert.deepEqual(f.sheets().find((s) => s.properties.title === name).values, rowsBefore[name]);
  assert.deepEqual(structuredClone([...f.files]), filesBefore);
  const writesBefore = f.calls.filter((c) => c.raw.includes('/upload/')).length;
  await altinaAction(f, altinaCommand('continuar-revision-humana', { runId: run.id }));
  await altinaAction(f, altinaCommand('iniciar-revision'));
  assert.equal(f.calls.filter((c) => c.raw.includes('/upload/')).length, writesBefore);
  assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns, [run]);
});

for (const [name, material, requirementId, code] of [
  [
    'different serial',
    { certificate: textPdf(['Marca: JLG', 'Modelo: 450AJ', 'Serie: 9999999999']) },
    'PEMP-EQ-II-01',
    'SERIAL_MISMATCH',
  ],
  [
    'expired certificate',
    { certificate: textPdf(['Vencimiento: 2020-01-01']) },
    'PEMP-EQ-II-01',
    'DOCUMENT_DATE_INVALID',
  ],
  [
    'corrupt PDF',
    { certificate: Buffer.from('%PDF-1.7\nTRUNCATED') },
    'PEMP-EQ-II-01',
    'PDF_UNREADABLE',
  ],
  [
    'corrupt photograph',
    { door: Buffer.from([255, 216, 255, 224, 0, 0, 1, 2]) },
    'PEMP-EQ-II-06',
    'IMAGE_CORRUPT',
  ],
])
  test(`Altina deterministic short-circuit: ${name} persists objective findings and never calls provider for that requirement`, async () => {
    const f = await altinaFixture(true, true, material);
    const files = structuredClone([...f.files]);
    const calls = [];
    const state = await finishAltina(f, 'conforme', 2000, calls);
    const run = state.altinaRuns[0];
    assert.equal(run.state, 'Completada');
    assert.equal(run.outcome, 'Subsanación requerida');
    assert.equal(calls.includes(requirementId), false);
    assert.ok(calls.length > 0);
    const check = run.deterministicChecks.find(
      (c) => c.requirementId === requirementId && c.signals.some((s) => s.code === code),
    );
    assert.ok(check);
    assert.equal(check.requiresAI, false);
    const result = run.results.find((r) => r.requirementId === requirementId);
    assert.equal(result.requiresAI, false);
    assert.equal(result.outcome, 'Subsanación requerida');
    assert.match(result.action, /evidencia/);
    assert.equal(state.records[0].status, 'En prevalidación');
    assert.deepEqual(state.records[0].observations, []);
    assert.equal(state.records[0].code, undefined);
    assert.deepEqual(structuredClone([...f.files]), files);
    assert.deepEqual(
      JSON.parse(f.sheets().find((s) => s.properties.title === 'TEA_Altina').values[1][6]),
      run,
    );
    for (const sheet of f.sheets().filter((s) => s.properties.title !== 'TEA_Altina'))
      for (const row of sheet.values)
        for (const value of row) assert.ok(!value.includes('"deterministicChecks":'));
  });
test('Altina deterministic duplicates remain informative, compatible with Mock, without automatically forcing subsanation', async () => {
  const same = textPdf(['Documento de prueba']);
  const f = await altinaFixture(true, true, { certificate: same, manual: same });
  const calls = [];
  const state = await finishAltina(f, 'conforme', 2000, calls);
  const run = state.altinaRuns[0];
  assert.equal(run.outcome, 'Prevalidación conforme');
  assert.equal(run.provider.simulated, true);
  assert.equal(calls.length, 3);
  assert.equal(
    run.deterministicChecks.filter(
      (c) =>
        ['certificate', 'manual'].includes(c.slotId) &&
        c.signals.some((s) => s.code === 'DUPLICATE_EVIDENCE'),
    ).length,
    2,
  );
  assert.ok(
    run.deterministicChecks.filter((c) => c.signals.some((s) => s.code === 'DUPLICATE_EVIDENCE'))
      .length >= 2,
  );
  assert.ok(run.results.every((r) => r.requiresAI === true)); // Mock conformity is simulated, not a semantic claim by deterministic code.
  assert.ok(run.deterministicChecks.every((c) => c.blockingOutcome === undefined));
});
test('Altina deterministically missing binary skips its provider; a storage outage remains a technical failure', async () => {
  const f = await altinaFixture();
  const read = f.repository.readAltinaEvidence;
  f.repository.readAltinaEvidence = async (owner, run, id) => {
    if (id === f.submitted.record.evidence[0].archivoId)
      throw Object.assign(new Error('missing'), { resourceMissing: true });
    return read(owner, run, id);
  };
  const calls = [];
  const state = await finishAltina(f, 'conforme', 2000, calls);
  assert.equal(state.altinaRuns[0].outcome, 'Subsanación requerida');
  assert.ok(!calls.includes('PEMP-EQ-II-01'));
  const outage = await altinaFixture();
  outage.repository.readAltinaEvidence = async () => {
    throw new Error('storage outage');
  };
  const failed = await finishAltina(outage);
  assert.equal(failed.altinaRuns[0].state, 'Fallida');
  assert.equal(failed.altinaRuns[0].outcome, null);
});
test('Altina existing historical payloads without deterministic fields load unchanged and are never reprocessed', async () => {
  const f = await altinaFixture();
  const state = await finishAltina(f);
  const historical = structuredClone(state.altinaRuns[0]);
  delete historical.deterministicChecks;
  delete historical.deterministicVersion;
  historical.results.forEach((result) => delete result.requiresAI);
  // This is a fixture of an old stored row, not a production write to TEA_ tabs.
  const row = f.sheets().find((s) => s.properties.title === 'TEA_Altina').values[1];
  row[6] = JSON.stringify(historical);
  assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns[0], historical);
  await assertNoAltinaWork(f);
  assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns[0], historical);
});

function fixtureOpenAI(change = () => {}, respond) {
  const calls = [];
  const provider = new OpenAIAltinaProvider({
    apiKey: 'NOT-A-REAL-KEY',
    transport: async (_url, options) => {
      const request = JSON.parse(options.body);
      const fields = request.text.format.schema.properties.fields.properties;
      const slot =
        'serial' in fields
          ? 'certificate'
          : 'documentType' in fields
            ? 'manual'
            : 'showsPhysicalManual' in fields
              ? 'manual-photo'
              : 'door';
      calls.push(slot);
      if (respond) return respond(slot, calls, options);
      const extraction = openAIExtraction(slot);
      change(extraction, slot);
      return jsonResponse(openAIResponse(extraction));
    },
  });
  return { provider, calls };
}
async function finishOpenAI(f, provider, timeoutMs = 2000) {
  const { createAltinaExecutor } = await import('../server/altina.mjs');
  const errors = [];
  const executor = createAltinaExecutor(f.repository, provider, {
    timeoutMs,
    intervalMs: 100000,
    onError: (e) => errors.push(e),
  });
  executor.wake(altinaOwner);
  let state;
  try {
    for (let i = 0; i < 500; i++) {
      state = await f.repository.load(altinaOwner);
      if (!state.altinaRuns.some((r) => ['Pendiente', 'Procesando'].includes(r.state))) break;
      await new Promise((resolve) => setTimeout(resolve, 3));
    }
  } finally {
    executor.stop();
  }
  assert.deepEqual(errors, []);
  assert.ok(state.altinaRuns.every((r) => !['Pendiente', 'Procesando'].includes(r.state)));
  return state;
}
test('OpenAI complete workflow: scanned PDF, independent calls, unique TEA_Altina trace and explicit start of human review', async () => {
  const { provider, calls } = fixtureOpenAI();
  const f = await altinaFixture(
    true,
    true,
    { certificate: textPdf([]) },
    { altinaProvider: provider },
  );
  const before = structuredClone([...f.files]);
  const state = await finishOpenAI(f, provider);
  const run = state.altinaRuns[0];
  assert.deepEqual(calls, ['certificate', 'manual', 'manual-photo', 'door']);
  assert.equal(run.state, 'Completada');
  assert.equal(run.outcome, 'Prevalidación conforme');
  assert.equal(run.provider.simulated, false);
  assert.equal(run.interpretations.length, 4);
  assert.equal(new Set(run.interpretations.map((i) => i.responseId)).size, 4);
  assert.equal(new Set(run.interpretations.map((i) => i.evidenceId)).size, 4);
  assert.deepEqual(run.consumption, {
    inputTokens: 4000,
    outputTokens: 400,
    cost: 0.006,
    currency: 'USD',
  });
  assert.ok(run.results.every((r) => r.evidence.every((e) => e.analyzed === true)));
  assert.equal(state.records[0].status, 'Presentado');
  assert.equal(state.records[0].code, undefined);
  assert.equal(state.records[0].validity, undefined);
  assert.equal(f.sheets().find((s) => s.properties.title === 'TEA_Altina').values.length, 2);
  for (const sheet of f.sheets().filter((s) => s.properties.title !== 'TEA_Altina')) {
    assert.ok(!JSON.stringify(sheet.values).includes('resp_'));
    assert.ok(!JSON.stringify(sheet.values).includes('altina-evidence-2'));
  }
  assert.ok(!JSON.stringify(run).includes('NOT-A-REAL-KEY'));
  assert.deepEqual(structuredClone([...f.files]), before);
  assert.equal(
    (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
    'En revisión humana',
  );
  await assertNoAltinaWork(f);
  assert.equal(calls.length, 4);
});
for (const [name, change, expected] of [
  [
    'observations',
    (x) => {
      x.issues = ['incomplete_document'];
    },
    'Prevalidación con observaciones',
  ],
  [
    'correction',
    (x) => {
      x.fields.serial.value = 'OTHER-SERIAL';
    },
    'Subsanación requerida',
  ],
  [
    'insufficient',
    (x) => {
      x.fields.serial = unknown();
    },
    'Información insuficiente',
  ],
])
  test(`OpenAI ${name}: correction/new version/reanalysis preserves history; bypass does not call AI again`, async () => {
    const { provider, calls } = fixtureOpenAI((x, slot) => {
      if (slot === 'certificate') change(x);
    });
    const f = await altinaFixture(true, true, {}, { altinaProvider: provider });
    let state = await finishOpenAI(f, provider);
    const original = structuredClone(state.altinaRuns[0]);
    assert.equal(original.outcome, expected);
    await assert.rejects(altinaAction(f, altinaCommand('iniciar-revision')), /Espera el resultado/);
    let action = await altinaAction(f, altinaCommand('corregir-altina', { runId: original.id }));
    assert.equal(action.record.status, 'Borrador');
    const record = structuredClone(action.record);
    record.data.position = 'SUPERVISOR';
    record.version++;
    record.updatedAt = new Date().toISOString();
    await f.repository.save(altinaOwner, { record, wizard, expectedRevision: action.revision });
    await altinaAction(f, altinaCommand('presentar'));
    state = await finishOpenAI(f, provider);
    const current = state.altinaRuns.find((r) => r.id !== original.id);
    assert.equal(calls.length, 4);
    assert.equal(current.reusedInterpretations.length, 4);
    assert.equal(current.interpretations, undefined);
    assert.equal(current.consumption, null);
    assert.equal(current.expedienteVersion, record.version);
    assert.deepEqual(
      state.altinaRuns.find((r) => r.id === original.id),
      original,
    );
    action = await altinaAction(
      f,
      altinaCommand('continuar-revision-humana', { runId: current.id }),
    );
    assert.equal(action.record.status, 'Presentado');
    assert.deepEqual(
      action.altinaRuns.find((r) => r.id === current.id),
      current,
    );
    await altinaAction(f, altinaCommand('iniciar-revision'));
    assert.equal(calls.length, 4);
  });
for (const failure of ['quota', 'timeout'])
  test(`OpenAI ${failure}: failure permits retry or human bypass; no hidden automatic retry`, async () => {
    let broken = true;
    const { provider, calls } = fixtureOpenAI(undefined, async (slot, _calls, { signal }) => {
      if (broken) {
        if (failure === 'quota')
          return jsonResponse({ error: { code: 'insufficient_quota' } }, 429);
        return new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('ABORT')), { once: true }),
        );
      }
      return jsonResponse(openAIResponse(openAIExtraction(slot)));
    });
    const f = await altinaFixture(true, true, {}, { altinaProvider: provider });
    let state = await finishOpenAI(f, provider, failure === 'timeout' ? 100 : 2000);
    const first = structuredClone(state.altinaRuns[0]);
    assert.equal(first.state, 'Fallida');
    assert.equal(first.error.code, failure === 'quota' ? 'OPENAI_QUOTA' : 'TIMEOUT');
    assert.equal(calls.length, 1);
    assert.equal(first.outcome, null);
    await altinaAction(f, altinaCommand('reintentar-altina', { runId: first.id }));
    state = await finishOpenAI(f, provider, failure === 'timeout' ? 100 : 2000);
    const second = state.altinaRuns.find((r) => r.id !== first.id);
    assert.equal(calls.length, 2);
    assert.deepEqual(
      state.altinaRuns.find((r) => r.id === first.id),
      first,
    );
    assert.equal(
      (await altinaAction(f, altinaCommand('continuar-revision-humana', { runId: second.id })))
        .record.status,
      'Presentado',
    );
    assert.equal(calls.length, 2);
    broken = false;
  });
test('OpenAI partial response usage survives a later failed photo; unknown total cost is not zero', async () => {
  const { provider, calls } = fixtureOpenAI(undefined, async (slot) =>
    slot === 'manual-photo'
      ? jsonResponse({ error: { code: 'insufficient_quota' } }, 429)
      : jsonResponse(openAIResponse(openAIExtraction(slot))),
  );
  const f = await altinaFixture(true, true, {}, { altinaProvider: provider });
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.equal(run.state, 'Fallida');
  assert.deepEqual(calls, ['certificate', 'manual', 'manual-photo']);
  assert.equal(run.interpretations.length, 3);
  assert.equal(run.interpretations[0].usage.inputTokens, 1000);
  assert.equal(run.interpretations[1].usage.inputTokens, 1000);
  assert.equal(run.interpretations[2].usage, null);
  assert.deepEqual(run.consumption, {});
  assert.equal(run.results.length, 1);
  assert.equal(f.sheets().find((s) => s.properties.title === 'TEA_Altina').values.length, 2);
});
for (const [name, files, material] of [
  ['missing evidence', false, {}],
  ['different serial', true, { certificate: textPdf(['Serie: WRONG-SERIAL']) }],
  ['expired certificate', true, { certificate: textPdf(['Vencimiento: 2020-01-01']) }],
  ['corrupt PDF', true, { certificate: Buffer.from('%PDF-1.7\nTRUNCATED') }],
])
  test(`OpenAI deterministic short-circuit ${name}: no certificate HTTP call`, async () => {
    const { provider, calls } = fixtureOpenAI();
    const f = await altinaFixture(true, files, material, { altinaProvider: provider });
    const state = await finishOpenAI(f, provider);
    assert.equal(calls.includes('certificate'), false);
    assert.equal(state.altinaRuns[0].outcome, 'Subsanación requerida');
    if (!files) assert.deepEqual(calls, []);
  });
test('OpenAI disabled never invokes injected HTTP; same explicit human-review transition', async () => {
  const { provider, calls } = fixtureOpenAI();
  const f = await altinaFixture(false, true, {}, { altinaProvider: provider });
  const state = await finishOpenAI(f, provider);
  assert.equal(state.altinaRuns[0].state, 'No ejecutada por configuración');
  assert.equal(state.records[0].status, 'Presentado');
  assert.deepEqual(calls, []);
  assert.equal(
    (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
    'En revisión humana',
  );
});

test('II.2 workflow: deterministic manual identity avoids its OpenAI call; the physical photo is still analyzed independently', async () => {
  const { provider, calls } = fixtureOpenAI();
  const bytes = await manualPdf();
  const f = await altinaFixture(true, true, { manual: bytes }, { altinaProvider: provider });
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.deepEqual(calls, ['certificate', 'manual-photo', 'door']);
  assert.equal(run.outcome, 'Prevalidación conforme');
  assert.equal(state.records[0].status, 'Presentado');
  assert.equal(
    run.deterministicChecks.find((c) => c.slotId === 'manual').manualResolution.method,
    'deterministic',
  );
  assert.equal(
    run.results
      .find((r) => r.requirementId === 'PEMP-EQ-II-02')
      .evidence.find((e) => e.slotId === 'manual').analyzed,
    false,
  );
  assert.equal(
    run.interpretations.some((i) => i.slotId === 'manual'),
    false,
  );
  assert.equal(run.interpretations.filter((i) => i.slotId === 'manual-photo').length, 1);
});
test('II.2 workflow: unmistakable manual mismatch requires correction without an OpenAI request for II.2', async () => {
  const { provider, calls } = fixtureOpenAI();
  const f = await altinaFixture(
    true,
    true,
    { manual: await manualPdf(['Manual del fabricante\nMarca: GENIE\nModelo: Z-45']) },
    { altinaProvider: provider },
  );
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.deepEqual(calls, ['certificate', 'manual-photo', 'door']);
  assert.equal(run.outcome, 'Subsanación requerida');
  assert.equal(
    run.deterministicChecks.find((c) => c.slotId === 'manual').manualResolution.method,
    'deterministic',
  );
  assert.equal(
    (await altinaAction(f, altinaCommand('corregir-altina', { runId: run.id }))).record.status,
    'Borrador',
  );
});
test('II.2 large-manual persistence: source stays whole in Drive/download, only pages 1–2 reach OpenAI; unknown result permits human bypass without another call', async () => {
  const { provider, calls } = fixtureOpenAI(undefined, async (slot, _calls, options) => {
    const extraction = openAIExtraction(slot);
    if (slot === 'manual') {
      const body = JSON.parse(options.body);
      const sent = Buffer.from(body.input[0].content[1].file_data.split(',')[1], 'base64');
      assert.equal((await PDFDocument.load(sent)).getPageCount(), 2);
      extraction.fields.brand = unknown();
      extraction.fields.models = unknown();
    }
    return jsonResponse(openAIResponse(extraction));
  });
  const bytes = await manualPdf(
    ['UNKNOWN COVER', 'UNKNOWN INDEX', 'LATER CONTENT'],
    11 * 1024 * 1024,
  );
  const f = await altinaFixture(true, true, { manual: bytes }, { altinaProvider: provider });
  const uploadsBefore = f.calls.filter((c) => c.raw.includes('/upload/')).length;
  const filesBefore = structuredClone([...f.files]);
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.deepEqual(calls, ['certificate', 'manual', 'manual-photo', 'door']);
  assert.equal(run.outcome, 'Información insuficiente');
  const source = state.records[0].evidence.find((e) => e.slotId === 'manual');
  assert.equal(source.size, bytes.length);
  const original = await f.repository.download(altinaOwner, source.archivoId);
  assert.deepEqual(original.bytes, bytes);
  assert.equal((await PDFDocument.load(original.bytes)).getPageCount(), 3);
  const analysis = run.interpretations.find((i) => i.slotId === 'manual');
  assert.deepEqual(analysis.scope.pages, [1, 2]);
  assert.equal(analysis.scope.sourcePageCount, 3);
  assert.deepEqual(run.preparations[0].pages, [1, 2]);
  assert.equal(run.preparations[0].state, 'completed');
  assert.equal(run.preparations[0].method, 'pdf-lib');
  assert.ok(analysis.scope.transmittedSize < source.size / 10);
  assert.equal(
    run.deterministicChecks.find((c) => c.slotId === 'manual').manualResolution.method,
    'requires_ai',
  );
  assert.equal(f.calls.filter((c) => c.raw.includes('/upload/')).length, uploadsBefore);
  assert.deepEqual(structuredClone([...f.files]), filesBefore);
  assert.equal(f.sheets().find((s) => s.properties.title === 'TEA_Altina').values.length, 2);
  assert.equal(
    (await altinaAction(f, altinaCommand('continuar-revision-humana', { runId: run.id }))).record
      .status,
    'Presentado',
  );
  assert.equal(calls.length, 4);
});

test('manual preparation failure persists its technical reason only in TEA_Altina and retains human bypass and retry', async () => {
  const realFixture = fixtureOpenAI();
  const provider = {
    id: 'openai',
    simulated: false,
    async inspect(input, signal) {
      const manual = input.evidence.find((e) => e.slotId === 'manual');
      if (!manual) return realFixture.provider.inspect(input, signal);
      await input.onPreparation({
        evidenceId: manual.archivoId,
        requirementId: input.evaluator.requirementId,
        slotId: 'manual',
        sourceHash: 'a'.repeat(64),
        pages: [1, 2],
        state: 'failed',
        errorCode: 'PAGE_EXTRACTION_UNSUPPORTED',
        condition: 'ENCRYPTED_BUT_READABLE',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      throw new AltinaOpenAIError('OPENAI_MANUAL_PREPARATION');
    },
  };
  const f = await altinaFixture(true, true, {}, { altinaProvider: provider });
  const filesBefore = structuredClone([...f.files]);
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.equal(run.state, 'Fallida');
  assert.equal(run.outcome, null);
  assert.equal(run.error.code, 'OPENAI_MANUAL_PREPARATION');
  assert.equal(run.preparations[0].errorCode, 'PAGE_EXTRACTION_UNSUPPORTED');
  assert.ok(!run.results.some((r) => r.requirementId === 'PEMP-EQ-II-02')); // No content verdict for an unprepared manual.
  assert.deepEqual(structuredClone([...f.files]), filesBefore);
  assert.deepEqual(
    JSON.parse(f.sheets().find((s) => s.properties.title === 'TEA_Altina').values[1][6])
      .preparations,
    run.preparations,
  );
  for (const sheet of f.sheets().filter((s) => s.properties.title !== 'TEA_Altina'))
    assert.ok(!JSON.stringify(sheet.values).includes('PAGE_EXTRACTION_UNSUPPORTED'));
  const retried = await altinaAction(f, altinaCommand('reintentar-altina', { runId: run.id }));
  assert.equal(retried.altinaRuns.length, 2);
  const next = retried.altinaRuns.find((r) => r.id !== run.id);
  assert.equal(next.state, 'Pendiente');
  assert.equal(next.previousRunId, run.id);
  await finishOpenAI(f, provider);
  const bypass = await altinaAction(
    f,
    altinaCommand('continuar-revision-humana', { runId: next.id }),
  );
  assert.equal(bypass.record.status, 'Presentado');
  assert.deepEqual(
    bypass.altinaRuns.find((r) => r.id === run.id),
    run,
  );
});

function expandedProvider(change = () => {}) {
  const calls = [];
  const provider = new OpenAIAltinaProvider({
    apiKey: 'TEST-ONLY',
    transport: async (_url, options) => {
      const body = JSON.parse(options.body),
        instruction = body.input[0].content[0].text;
      const entries = ['PEMP-EQUIPO-v2', 'PEMP-OPERADOR-v2']
        .flatMap((requirementsVersion) => activeAltinaEvaluators({ requirementsVersion }))
        .flatMap((d) =>
          [...d.evidenceSlots, ...(d.naEvidenceSlots ?? [])].map((slot) => ({
            d,
            slot,
            task: evidenceTask(d.requirementId, slot),
          })),
        );
      const found = entries.find((e) => instruction.startsWith(e.task.instruction));
      assert.ok(found);
      const { slot, d, task } = found;
      calls.push({ requirementId: d.requirementId, slot });
      let extraction;
      if (['certificate', 'factory', 'manual', 'manual-photo', 'door'].includes(slot))
        extraction = openAIExtraction(slot);
      else {
        const image = d.evidenceFormats?.[slot] === 'image';
        const fields = Object.fromEntries(
          Object.entries(task.schema.properties.fields.properties).map(([k, s]) => [
            k,
            s.properties.value.type.includes('boolean')
              ? { value: true, status: 'identified', confidence: 'high', page: image ? null : 1 }
              : unknown(),
          ]),
        );
        const set = (k, value) =>
          (fields[k] = { value, status: 'identified', confidence: 'high', page: image ? null : 1 });
        if (slot === 'records') {
          set(
            'latestDate',
            new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()),
          );
          set('earliestDate', '2026-01-01');
        }
        if (slot === 'competence') {
          set('operatorName', 'DATOS DE DEMOSTRACIÓN');
          set('scopeGroups', ['A']);
          set('scopeTypes', ['1']);
          set('equipmentKinds', ['scissor']);
          fields.coversAllPemp = {
            value: false,
            status: 'identified',
            confidence: 'high',
            page: 1,
          };
        }
        extraction = { fields, issues: [], explanation: 'Fixture estructurada aislada.' };
      }
      change(extraction, slot);
      return jsonResponse(openAIResponse(extraction));
    },
  });
  return { provider, calls };
}
test('v2 alternative solution preserves pending human decision; continuation requires no further AI and an explicit reviewer decision', async () => {
  const { provider, calls } = expandedProvider();
  const f = await altinaFixture(
    true,
    true,
    {},
    { testV2: true, testAlternative: true, altinaProvider: provider },
  );
  let state = await finishOpenAI(f, provider);
  const run = state.altinaRuns[0],
    system = run.results.find((r) => r.requirementId === 'PEMP-EQ-IV-15');
  assert.equal(run.state, 'Completada');
  assert.equal(system.humanDecisionRequired, true);
  assert.equal(system.outcome, 'Información insuficiente');
  assert.equal(state.records[0].code, undefined);
  const before = calls.length;
  await altinaAction(f, altinaCommand('continuar-revision-humana', { runId: run.id }));
  await altinaAction(f, altinaCommand('iniciar-revision'));
  const decision = await altinaAction(
    f,
    altinaCommand('conformidad-documental', {
      text: 'El revisor acepta la solución propuesta en esta prueba.',
    }),
  );
  assert.equal(decision.record.status, 'Conforme documentalmente');
  assert.equal(decision.record.code, undefined);
  assert.equal(calls.length, before);
  state = await f.repository.load(altinaOwner);
  assert.deepEqual(state.altinaRuns[0], run);
});
test('v2 equipment pipeline persists all eleven evaluators and separate component photos through existing Drive/TEA_Altina, never evaluates declarations', async () => {
  const { provider, calls } = expandedProvider();
  const f = await altinaFixture(true, true, {}, { testV2: true, altinaProvider: provider });
  const before = structuredClone([...f.files]);
  const state = await finishOpenAI(f, provider),
    run = state.altinaRuns[0];
  assert.equal(
    run.state,
    'Completada',
    JSON.stringify({
      error: run.error,
      results: run.results.map((r) => r.requirementId),
      last: run.interpretations?.at(-1),
    }),
  );
  assert.equal(run.outcome, 'Prevalidación conforme');
  assert.equal(run.results.length, 11);
  assert.equal(state.records[0].status, 'Presentado');
  assert.equal(run.interpretations.length, 13);
  assert.deepEqual(structuredClone([...f.files]), before);
  for (const id of ['II-07', 'II-08', 'III-10', 'III-11', 'III-12', 'III-13', 'III-14'])
    assert.ok(!calls.some((c) => c.requirementId === 'PEMP-EQ-' + id));
  assert.deepEqual(
    calls.filter((c) => c.requirementId === 'PEMP-EQ-IV-15').map((c) => c.slot),
    ['harness', 'restraint'],
  );
  for (const s of f.sheets().filter((s) => s.properties.title !== 'TEA_Altina'))
    assert.ok(!JSON.stringify(s.values).includes('"interpretations":'));
  assert.equal(
    (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
    'En revisión humana',
  );
});
test('v2 operator route compares its verified target equipment and preserves observation and human-review continuation', async () => {
  const { provider, calls } = expandedProvider();
  const f = await altinaFixture(
    true,
    true,
    {},
    {
      testV2: true,
      testRecordType: 'pemp-operator',
      altinaProvider: provider,
      beforePresent: async (f, record) => {
        const target = f.app.createDraft('pemp-equipment');
        Object.assign(target.data, {
          group: 'Grupo B',
          pempType: 'Tipo 3',
          equipmentType: 'Brazo articulado',
        });
        await f.repository.save(altinaOwner, { record: target, wizard, expectedRevision: 0 });
        record.data.targetEquipmentId = target.id;
      },
    },
  );
  const state = await finishOpenAI(f, provider),
    operator = state.records.find((r) => r.id === f.id),
    run = state.altinaRuns[0];
  assert.equal(run.state, 'Completada');
  assert.equal(run.outcome, 'Prevalidación con observaciones');
  assert.equal(operator.status, 'En prevalidación');
  assert.deepEqual(
    calls.map((c) => c.slot),
    ['competence'],
  );
  assert.ok(run.results[0].findings.some((f) => f.includes('incompatible')));
  const bypass = await altinaAction(
    f,
    altinaCommand('continuar-revision-humana', { runId: run.id }),
  );
  assert.equal(bypass.record.status, 'Presentado');
  assert.equal(
    (await altinaAction(f, altinaCommand('iniciar-revision'))).record.status,
    'En revisión humana',
  );
  assert.deepEqual((await f.repository.load(altinaOwner)).altinaRuns[0], run);
});

test('human observation batch survives Sheets reload as one atomic idempotent decision; invalid item writes nothing', async () => {
  const f = await altinaFixture(false);
  await altinaAction(f, altinaCommand('iniciar-revision'));
  const before = await f.repository.load(altinaOwner);
  await assert.rejects(
    altinaAction(
      f,
      altinaCommand('observar', {
        text: 'Revisión',
        observations: [
          { text: 'Corrección válida de prueba' },
          { text: 'No válida', requirementId: 'UNKNOWN' },
        ],
      }),
    ),
    /pertenece/,
  );
  assert.deepEqual(await f.repository.load(altinaOwner), before);
  const command = altinaCommand('observar', {
    text: 'Observaciones de revisión humana',
    observations: [
      { text: 'Adjunta el programa actualizado.', requirementId: 'PEMP-EQ-II-03' },
      { text: 'Reemplaza la imagen de acceso.', requirementId: 'PEMP-EQ-II-06' },
    ],
  });
  const issued = await altinaAction(f, command);
  assert.equal(issued.record.status, 'Observado');
  assert.equal(issued.record.observations.length, 2);
  const reloaded = await f.repository.load(altinaOwner);
  assert.deepEqual(reloaded.records[0].observations, issued.record.observations);
  assert.equal(
    reloaded.records[0].workflow.events.filter((e) => e.command.id === command.id).length,
    1,
  );
  assert.equal((await altinaAction(f, command)).record.observations.length, 2);
});

test('human corrections need no comments and server records automatic presentation trail; resolution is explicit and needs no rationale', async () => {
  const f = await altinaFixture(false);
  await altinaAction(f, altinaCommand('iniciar-revision'));
  const issued = await altinaAction(
    f,
    altinaCommand('observar', {
      text: 'Comprueba nuevamente la fotografía de acceso.',
      requirementId: 'PEMP-EQ-II-06',
    }),
  );
  const oldSnapshots = structuredClone(issued.record.submittedSnapshots);
  const sent = await altinaAction(f, altinaCommand('presentar'));
  const observation = sent.record.observations[0];
  assert.equal(observation.reply.automatic, true);
  assert.equal(observation.reply.text, '');
  assert.deepEqual(observation.reply.changes, []);
  assert.equal(observation.resolved, false);
  assert.deepEqual(sent.record.submittedSnapshots.slice(0, -1), oldSnapshots);
  await altinaAction(f, altinaCommand('iniciar-revision'));
  const resolved = await altinaAction(
    f,
    altinaCommand('resolver', { observationId: observation.id, text: '' }),
  );
  assert.equal(resolved.record.observations[0].resolved, true);
  assert.equal(resolved.record.status, 'En revisión humana');
  assert.equal(resolved.record.code, undefined);
  assert.deepEqual(
    (await f.repository.load(altinaOwner)).records[0].observations,
    resolved.record.observations,
  );
});

test('review return keeps one observation and persists correction requests, explanations and historical replies without new files', async () => {
  const f = fixture();
  const draft = f.app.createDraft('pemp-operator');
  for (const field of fieldsFor(draft.type))
    draft.data[field.key] =
      field.options?.[0] ?? (field.type === 'date' ? '2026-01-01' : 'DATOS DE DEMOSTRACIÓN');
  draft.data.company = 'SERVIMARSA';
  draft.data.identity = '12345678';
  draft.data.certificateExpiry = '2099-12-31';
  const requirement = draft.requirementsSnapshot[0];
  f.app.updateResponse(draft.id, requirement.id, {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  const file = new File(['%PDF-1.4\nTEST CERTIFICATE'], 'capacitacion.pdf', {
    type: 'application/pdf',
  });
  await f.app.attachEvidence(draft.id, requirement.id, requirement.evidence[0].id, file);
  let record = structuredClone(f.app.getRecord(draft.id));
  record.evidence[0] = await f.repository.upload(
    session,
    record,
    record.evidence[0].archivoId,
    file,
  );
  await f.repository.save(session, { record, wizard, expectedRevision: 0 });
  let revision = 1;
  const owner = {
    ...session,
    actor: {
      subject: 'TEST-OWNER',
      name: 'QA',
      email: 'qa@example.test',
      canReviewPilot: true,
      allowSelfReviewPilot: true,
    },
  };
  async function action(action, extra = {}) {
    const result = await f.repository.review(owner, {
      id: record.id,
      command: { id: crypto.randomUUID(), action, ...extra },
      expectedRevision: revision,
    });
    record = result.record;
    revision = result.revision;
    return result;
  }
  await action('presentar');
  await action('iniciar-revision');
  await action('observar', {
    text: 'Aclara el alcance del documento.',
    requirementId: requirement.id,
  });
  const id = record.observations[0].id;
  await action('responder', { observationId: id, text: 'Primera explicación del solicitante.' });
  await action('presentar');
  await action('iniciar-revision');
  const returned = await action('observar', {
    text: 'Requiere corrección adicional',
    observations: [
      {
        observationId: id,
        requirementId: requirement.id,
        text: 'Especifica el alcance para el modelo indicado.',
      },
    ],
  });
  assert.equal(returned.record.observations.length, 1);
  assert.equal(returned.record.observations[0].resolved, false);
  assert.equal(returned.record.status, 'Observado');
  await action('responder', {
    observationId: id,
    text: 'Segunda explicación con el alcance específico.',
  });
  await action('presentar');
  const restored = (await f.repository.load(session)).records[0];
  assert.equal(restored.observations.length, 1);
  assert.equal(restored.observations[0].text, 'Aclara el alcance del documento.');
  assert.equal(
    restored.observations[0].correctionRequests[0].text,
    'Especifica el alcance para el modelo indicado.',
  );
  assert.equal(
    restored.observations[0].reply.text,
    'Segunda explicación con el alcance específico.',
  );
  assert.ok(
    restored.observations[0].replyHistory.some(
      (r) => r.text === 'Primera explicación del solicitante.',
    ),
  );
  assert.equal(f.calls.filter((c) => c.raw.includes('/upload/')).length, 1);
});

test('operator accreditation persists exact equipment authorizations, requires certificate/permission and retries idempotently without allocating an equipment code', async () => {
  const registry = createCertificateRegistry(':memory:');
  try {
    const f = await altinaFixture(false, true, {}, { testV2: true, certificateRegistry: registry });
    const owner = { ...altinaOwner, actor: { ...altinaActor, canAccreditEquipment: true } };
    async function review(id, action, extra = {}) {
      const state = await f.repository.load(owner);
      return f.repository.review(owner, {
        id,
        expectedRevision: state.revisions[id],
        command: { id: crypto.randomUUID(), action, ...extra },
      });
    }
    await review(f.id, 'iniciar-revision');
    const equipment = (await review(f.id, 'acreditar-equipo', { text: '' })).record;
    const operator = f.app.createDraft('pemp-operator');
    Object.assign(operator.data, {
      name: 'OPERADOR DE PRUEBA',
      identity: '12345678',
      site: equipment.data.site,
      company: equipment.data.company,
      position: 'OPERADOR',
      scope: equipment.data.equipmentType,
      group: equipment.data.group,
      pempType: equipment.data.pempType,
      brand: '',
      model: '',
      certificateExpiry: '',
      targetEquipmentIds: JSON.stringify([equipment.id]),
    });
    const requirement = operator.requirementsSnapshot[0],
      file = new File([textPdf()], 'capacitacion.pdf', { type: 'application/pdf' });
    await f.app.attachEvidence(operator.id, requirement.id, requirement.evidence[0].id, file);
    const draft = structuredClone(f.app.getRecord(operator.id));
    draft.evidence[0] = await f.repository.upload(owner, draft, draft.evidence[0].archivoId, file);
    await f.repository.save(owner, { record: draft, wizard, expectedRevision: 0 });
    await review(operator.id, 'presentar');
    await review(operator.id, 'iniciar-revision');
    const state = await f.repository.load(owner),
      op = { id: crypto.randomUUID(), action: 'acreditar-operador' };
    const input = { id: operator.id, expectedRevision: state.revisions[operator.id], command: op };
    await assert.rejects(
      f.repository.review({ ...owner, actor: { ...owner.actor, canReviewPilot: false } }, input),
      /autorizada/,
    );
    const result = await f.repository.review(owner, input);
    assert.equal(result.record.status, 'Acreditado');
    assert.equal(result.record.validity.expiresAt, undefined);
    assert.equal(result.record.operatorAuthorizations[0].equipmentId, equipment.id);
    assert.equal(result.record.operatorAuthorizations[0].equipmentCode, equipment.code);
    assert.equal(result.record.documents.length, 0);
    assert.equal(result.record.code, undefined);
    const repeated = await f.repository.review(owner, input);
    assert.equal(repeated.revision, result.revision);
    assert.deepEqual(
      (await f.repository.load(owner)).records.find((r) => r.id === operator.id),
      JSON.parse(JSON.stringify(result.record)),
    );
    assert.equal(registry.get(operator.id), undefined);
    await assert.rejects(
      f.repository.save(owner, {
        record: result.record,
        wizard,
        expectedRevision: result.revision,
      }),
      /bloqueado/,
    );
  } finally {
    registry.close();
  }
});

test('contractor maintenance enforces duplicates, version, historical use and soft deactivation while preserving original sheet columns', async () => {
  const f = fixture();
  await f.repository.prepare(session);
  const owner = { ...session, actor: { canReviewPilot: true } };
  let data = await f.repository.companies(owner);
  data = await f.repository.addCompany(owner, {
    action: 'add',
    name: 'EMPRESA NUEVA',
    sites: ['Lima'],
    expectedVersion: data.version,
  });
  const company = data.companies.find((c) => c.name === 'EMPRESA NUEVA');
  await assert.rejects(
    f.repository.addCompany(owner, {
      action: 'add',
      name: ' empresa   nueva ',
      sites: ['Junín'],
      expectedVersion: data.version,
    }),
    /ya está registrada/,
  );
  const draft = f.app.createDraft('pemp-equipment');
  draft.data = { company: company.name, companyId: company.id, site: 'Lima' };
  await f.repository.save(owner, { record: draft, wizard, expectedRevision: 0 });
  await assert.rejects(
    f.repository.addCompany(owner, {
      action: 'delete',
      id: company.id,
      expectedVersion: data.version,
    }),
    /desactivarla/,
  );
  data = await f.repository.addCompany(owner, {
    action: 'edit',
    id: company.id,
    name: 'EMPRESA RENOMBRADA',
    sites: ['Lima', 'Junín'],
    expectedVersion: data.version,
  });
  assert.equal((await f.repository.load(owner)).records[0].data.company, 'EMPRESA NUEVA');
  data = await f.repository.addCompany(owner, {
    action: 'deactivate',
    id: company.id,
    expectedVersion: data.version,
  });
  assert.equal(data.companies.find((c) => c.id === company.id).active, false);
  await assert.rejects(
    f.repository.addCompany(owner, {
      action: 'add',
      name: 'EMPRESA NUEVA',
      sites: ['Junín'],
      expectedVersion: data.version,
    }),
    /desactivada/,
  );
  const stale = data.version;
  data = await f.repository.addCompany(owner, {
    action: 'activate',
    id: company.id,
    expectedVersion: data.version,
  });
  await assert.rejects(
    f.repository.addCompany(owner, {
      action: 'add',
      name: 'OTRA EMPRESA',
      sites: ['Lima'],
      expectedVersion: stale,
    }),
    /Actualiza/,
  );
  data = await f.repository.addCompany(owner, {
    action: 'add',
    name: 'EMPRESA SIN USO',
    sites: ['Junín'],
    expectedVersion: data.version,
  });
  const unused = data.companies.find((c) => c.name === 'EMPRESA SIN USO');
  data = await f.repository.addCompany(owner, {
    action: 'delete',
    id: unused.id,
    expectedVersion: data.version,
  });
  assert.ok(!data.companies.some((c) => c.id === unused.id));
  assert.deepEqual(f.sheets().find((s) => s.properties.title === 'TEA_Empresas').values[0], [
    'id',
    'empresa',
    'sedes',
  ]);
});

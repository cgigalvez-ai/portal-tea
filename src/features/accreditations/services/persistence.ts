import type { AltinaAgentService } from './contracts';
import type { AltinaPrevalidationResult } from '../domain/altina';
import type { PilotActor, PilotCommand } from '../domain/reviewWorkflow';
import type { Accreditation, EquipmentOperatorRelation, Evidence } from '../domain/models';
import type { AccreditationStore, SessionDocumentStorage } from './contracts';
import type { WizardSessionState } from './wizardSession';
export interface RemoteState {
  altinaRuns?: AltinaPrevalidationResult[];
  altinaEnabled?: boolean;
  initialized: boolean;
  records: Accreditation[];
  relations: EquipmentOperatorRelation[];
  wizards: Record<string, WizardSessionState>;
  revisions: Record<string, number>;
}
export interface PersistenceApi {
  altina?(
    id: string,
  ): Promise<{ record: Accreditation; revision: number; runs: AltinaPrevalidationResult[] }>;
  configureAltina?(enabled: boolean, csrf: string): Promise<{ enabled: boolean }>;
  connect(ticket: string): Promise<void>;
  status(): Promise<{ connected: boolean; canWrite: boolean; csrf?: string; actor?: PilotActor }>;
  load(): Promise<RemoteState>;
  upload(record: Accreditation, evidence: Evidence, file: File, csrf: string): Promise<Evidence>;
  review(
    input: { id: string; command: PilotCommand; expectedRevision: number },
    csrf: string,
  ): Promise<{
    record: Accreditation;
    revision: number;
    savedAt: string;
    altinaRuns?: AltinaPrevalidationResult[];
    altinaEnabled?: boolean;
  }>;
  save(
    input: {
      record: Accreditation;
      wizard: WizardSessionState;
      relations: EquipmentOperatorRelation[];
      expectedRevision: number;
    },
    csrf: string,
  ): Promise<{ revision: number; savedAt: string }>;
}
export interface PersistenceStatus {
  actor?: PilotActor;
  phase: 'loading' | 'local' | 'ready' | 'error';
  canWrite: boolean;
  message: string;
}
export function createPersistenceController(deps: {
  store: AccreditationStore;
  storage: SessionDocumentStorage;
  hydrate(records: Accreditation[], relations: EquipmentOperatorRelation[]): void;
  getFile(id: string): File | undefined;
  readWizard(id: string): Readonly<WizardSessionState>;
  restoreWizard(id: string, wizard: WizardSessionState): void;
  api: PersistenceApi;
}) {
  let status: PersistenceStatus = {
    phase: 'loading',
    canWrite: false,
    message: 'Cargando conexión y borradores…',
  };
  let csrf = '';
  let altinaRuns: AltinaPrevalidationResult[] = [];
  let altinaEnabled = false;
  let initialization: Promise<void> | undefined;
  const revisions = new Map<string, number>();
  const saved = new Map<string, string>();
  const operations = new Map<string, PilotCommand>();
  const reviewing = new Map<string, Promise<void>>();
  const saving = new Map<string, Promise<string>>();
  const certificateStates = new Map<string, 'processing' | 'checking' | 'uncertain'>();
  const certificateBefore = new Map<string, { fingerprint: string; operationKey: string }>();
  const listeners = new Set<() => void>();
  const emit = (next: PersistenceStatus) => {
    status = next;
    listeners.forEach((fn) => fn());
  };
  const fingerprint = (r: Accreditation, wizard = deps.readWizard(r.id)) =>
    JSON.stringify({ record: r, wizard, relations: deps.store.listRelations(r.id) });
  async function reconcileCertificate(id: string) {
    certificateStates.set(id, 'checking');
    emit({ ...status });
    try {
      const remote = await deps.api.load();
      const approved = remote.records.find(
        (r) => r.id === id && r.status === 'Acreditado' && r.code && r.validity,
      );
      const live = deps.store.get(id);
      const pending = certificateBefore.get(id);
      if (live && pending?.fingerprint !== fingerprint(live))
        throw new Error(
          'El expediente cambió. Conservamos tus cambios locales; revisa el resultado antes de continuar.',
        );
      if (approved) {
        if (!Number.isSafeInteger(remote.revisions[id]) || remote.revisions[id] < 1)
          throw new Error('Respuesta de revisión no válida.');
        deps.store.save(approved);
        deps.storage.synchronizeMetadata(approved.evidence);
        revisions.set(id, remote.revisions[id]);
        saved.set(id, fingerprint(approved));
        certificateBefore.delete(id);
        if (pending) operations.delete(pending.operationKey);
      }
      certificateStates.delete(id);
      return !!approved;
    } catch (error) {
      certificateStates.set(id, 'uncertain');
      throw error;
    } finally {
      emit({ ...status });
    }
  }
  function initialize(ticket?: string) {
    if (initialization) return initialization;
    initialization = (async () => {
      emit({ phase: 'loading', canWrite: false, message: 'Cargando conexión y borradores…' });
      try {
        if (ticket) await deps.api.connect(ticket);
        const info = await deps.api.status();
        if (!info.connected) {
          emit({
            phase: 'local',
            canWrite: false,
            message:
              'Modo local: los cambios se perderán al recargar. Conecta Google para recuperar y guardar borradores.',
          });
          return;
        }
        csrf = info.csrf ?? '';
        const remote = await deps.api.load();
        if (
          !Array.isArray(remote.records) ||
          !Array.isArray(remote.relations) ||
          !remote.revisions ||
          !remote.wizards
        )
          throw new Error('Respuesta de almacenamiento no válida.');
        altinaRuns = remote.altinaRuns ?? [];
        altinaEnabled = remote.altinaEnabled ?? false;
        deps.hydrate(remote.records, remote.relations);
        for (const record of remote.records) {
          revisions.set(record.id, remote.revisions[record.id]);
          if (remote.wizards[record.id]) deps.restoreWizard(record.id, remote.wizards[record.id]);
          saved.set(record.id, fingerprint(record));
        }
        emit({
          phase: 'ready',
          actor: info.actor,
          canWrite: info.canWrite,
          message: info.canWrite
            ? 'Google conectado. Usa Guardar borrador para conservar cambios y evidencias.'
            : 'Google conectado en lectura. Vuelve a autorizar escritura desde la conexión local.',
        });
      } catch (e) {
        emit({
          phase: 'error',
          canWrite: false,
          message:
            e instanceof Error
              ? e.message
              : 'No se pudieron recuperar los expedientes. Reintenta la conexión.',
        });
      }
    })();
    return initialization;
  }
  async function persist(id: string) {
    await initialize();
    if (status.phase === 'local')
      return 'Borrador conservado solo en memoria. Conecta Google para guardarlo antes de recargar.';
    if (status.phase !== 'ready' || !status.canWrite)
      throw new Error(
        'Google no está disponible con permisos de escritura. Reconecta antes de guardar.',
      );
    const current = deps.store.get(id);
    if (!current) throw new Error('Expediente no disponible.');
    const record = structuredClone(current);
    const wizard = { ...deps.readWizard(id) };
    const relations = structuredClone(deps.store.listRelations(id));
    for (let index = 0; index < record.evidence.length; index++) {
      const evidence = record.evidence[index];
      if (evidence.externalFileId) continue;
      const file = deps.getFile(evidence.archivoId);
      if (!file) {
        if (evidence.archived) {
          record.evidence[index] = { ...evidence, storageProvider: 'metadata-only' };
          continue;
        }
        throw new Error(
          'Una evidencia ya no está disponible en memoria. Vuelve a adjuntarla antes de guardar.',
        );
      }
      record.evidence[index] = await deps.api.upload(record, evidence, file, csrf);
      // Keep successful uploads on retry, without overwriting edits made while the upload ran.
      const live = deps.store.get(id)!;
      deps.store.save({
        ...live,
        evidence: live.evidence.map((item) =>
          item.archivoId === evidence.archivoId
            ? {
                ...item,
                externalFileId: record.evidence[index].externalFileId,
                storageProvider: 'google-drive',
              }
            : item,
        ),
      });
    }
    const result = await deps.api.save(
      { record, wizard, relations, expectedRevision: revisions.get(id) ?? 0 },
      csrf,
    );
    revisions.set(id, result.revision);
    saved.set(id, JSON.stringify({ record, wizard, relations }));
    deps.storage.synchronizeMetadata(record.evidence);
    const live = deps.store.get(id)!;
    const normalized = {
      ...live,
      evidence: live.evidence.map((e) => {
        const persisted = record.evidence.find((item) => item.archivoId === e.archivoId);
        return persisted
          ? {
              ...e,
              externalFileId: persisted.externalFileId,
              storageProvider: persisted.storageProvider,
            }
          : e;
      }),
    };
    deps.store.save(normalized);
    const pending = fingerprint(normalized) !== saved.get(id);
    return pending
      ? 'Borrador guardado en Google. Hay cambios posteriores pendientes: vuelve a guardar.'
      : 'Borrador y evidencias guardados en Google. Puedes retomarlos al volver a abrir el portal conectado.';
  }
  const altina: AltinaAgentService = {
    runs: (id) => altinaRuns.filter((r) => r.expedienteId === id),
    enabled: () => altinaEnabled,
    async configure(enabled) {
      await initialize();
      if (!deps.api.configureAltina || !status.actor?.canReviewPilot || !status.canWrite)
        throw new Error('Conecta la cuenta administradora con permisos de escritura.');
      const result = await deps.api.configureAltina(enabled, csrf);
      altinaEnabled = result.enabled;
      emit({ ...status });
    },
    async refresh(id) {
      if (!deps.api.altina || status.phase !== 'ready' || reviewing.has(id) || saving.has(id))
        return;
      const live = deps.store.get(id);
      const before = live && fingerprint(live);
      const remote = await deps.api.altina(id);
      altinaRuns = [...altinaRuns.filter((r) => r.expedienteId !== id), ...remote.runs];
      const current = deps.store.get(id);
      // Polling cannot overwrite a local edit, a wizard move, or an in-flight review.
      if (
        current &&
        before === fingerprint(current) &&
        before === saved.get(id) &&
        !reviewing.has(id) &&
        !saving.has(id)
      ) {
        revisions.set(id, remote.revision);
        deps.store.save(remote.record);
        deps.storage.synchronizeMetadata(remote.record.evidence);
        saved.set(id, fingerprint(remote.record));
      }
      emit({ ...status });
    },
  };
  return {
    altina,
    getStatus: () => status,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    initialize,
    retry: () => {
      initialization = undefined;
      return initialize();
    },
    hasUnsavedChanges: () => deps.store.list().some((r) => fingerprint(r) !== saved.get(r.id)),
    hasSavedRecord: (id: string) => revisions.has(id),
    certificateState: (id: string) => certificateStates.get(id),
    reconcileCertificate,
    async review(
      id: string,
      input: Omit<PilotCommand, 'id'> & {
        text?: string;
        observationId?: string;
        requirementId?: string;
        runId?: string;
        observations?: { text: string; requirementId?: string; observationId?: string }[];
      },
    ) {
      if (reviewing.has(id) || saving.has(id))
        throw new Error('Espera a que termine la operación actual.');
      if (status.phase !== 'ready' || !status.actor)
        throw new Error('Vuelve a conectar Google para identificar al responsable.');
      const record = deps.store.get(id);
      if (!record || fingerprint(record) !== saved.get(id))
        throw new Error('Guarda todos los cambios antes de realizar una acción de revisión.');
      const key = JSON.stringify({ id, ...input });
      const command =
        operations.get(key) ?? ({ ...input, id: crypto.randomUUID() } as PilotCommand);
      operations.set(key, command);
      const before = fingerprint(record);
      if (input.action === 'acreditar-equipo') {
        if (certificateStates.get(id) === 'uncertain')
          throw new Error('Comprueba primero el resultado de la acreditación pendiente.');
        certificateBefore.set(id, { fingerprint: before, operationKey: key });
        certificateStates.set(id, 'processing');
      }
      const promise = (async () => {
        let result;
        try {
          result = await deps.api.review(
            { id, command, expectedRevision: revisions.get(id) ?? 0 },
            csrf,
          );
        } catch (error) {
          if (command.action !== 'acreditar-equipo') throw error;
          try {
            if (await reconcileCertificate(id)) return;
          } catch {
            throw new Error(
              'No se pudo confirmar el resultado. Pulsa Comprobar resultado antes de reintentar la acreditación.',
            );
          }
          throw error;
        }
        revisions.set(id, result.revision);
        if (fingerprint(deps.store.get(id)!) !== before)
          throw new Error(
            'La acción se registró en Google, pero el formulario cambió durante el proceso. Conservamos tus cambios locales; no recargues y revisa el expediente antes de continuar.',
          );
        if (result.altinaRuns) altinaRuns = result.altinaRuns;
        if (result.altinaEnabled !== undefined) altinaEnabled = result.altinaEnabled;
        deps.store.save(result.record);
        deps.storage.synchronizeMetadata(result.record.evidence);
        saved.set(id, fingerprint(result.record));
        operations.delete(key);
        certificateStates.delete(id);
        certificateBefore.delete(id);
      })().finally(() => {
        reviewing.delete(id);
        if (certificateStates.get(id) === 'processing') certificateStates.delete(id);
        emit({ ...status });
      });
      reviewing.set(id, promise);
      emit({ ...status });
      return promise;
    },
    isReviewing: (id: string) => reviewing.has(id),
    isRecordSaved: (id: string) => {
      const record = deps.store.get(id);
      return !!record && fingerprint(record) === saved.get(id);
    },
    save(id: string) {
      const active = saving.get(id);
      if (active) return active;
      const promise = persist(id).finally(() => saving.delete(id));
      saving.set(id, promise);
      return promise;
    },
  };
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/persistence/${path}`, {
      ...options,
      signal: AbortSignal.timeout(120000),
    });
  } catch {
    throw new Error(
      'No se pudo contactar con Google a través del backend local. Revisa localhost:3000 y reintenta.',
    );
  }
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('El backend local no está disponible. Inícialo con npm run dev:server.');
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'No se pudo completar la operación.');
  return result as T;
}
export const browserPersistenceApi: PersistenceApi = {
  altina: (id) => request(`altina/${encodeURIComponent(id)}`),
  configureAltina: (enabled, csrf) =>
    request('altina/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tea-Csrf': csrf },
      body: JSON.stringify({ enabled }),
    }),
  connect: (ticket) =>
    request('connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    }),
  status: () => request('status'),
  review: (input, csrf) =>
    request('review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tea-Csrf': csrf },
      body: JSON.stringify(input),
    }),
  load: () => request('state'),
  upload: (record, evidence, file, csrf) => {
    const form = new FormData();
    form.set('record', JSON.stringify(record));
    form.set('evidenceId', evidence.archivoId);
    form.set('file', file);
    return request('upload', { method: 'POST', headers: { 'X-Tea-Csrf': csrf }, body: form });
  },
  save: (input, csrf) =>
    request('save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tea-Csrf': csrf },
      body: JSON.stringify(input),
    }),
};

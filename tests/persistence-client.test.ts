import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { createPersistenceController } from '../src/features/accreditations/services/persistence.ts';
import type {
  PersistenceApi,
  RemoteState,
} from '../src/features/accreditations/services/persistence.ts';
import type { WizardSessionState } from '../src/features/accreditations/services/wizardSession.ts';
const wizard: WizardSessionState = { step: 0, visited: 0, expanded: null, finalizedVersion: null };
function fixture() {
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService(memory);
  let remote: RemoteState = {
    initialized: true,
    records: [],
    relations: [],
    wizards: {},
    revisions: {},
  };
  let fail = false;
  let uploadCount = 0;
  let saveCount = 0;
  const states = new Map<string, WizardSessionState>();
  const api: PersistenceApi = {
    connect: async () => {},
    review: async () => {
      throw new Error('REVISIÓN NO UTILIZADA EN ESTE FIXTURE');
    },
    status: async () => ({ connected: true, canWrite: true, csrf: 'TEST' }),
    load: async () => structuredClone(remote),
    upload: async (_record, evidence) => {
      uploadCount++;
      return {
        ...evidence,
        storageProvider: 'google-drive',
        externalFileId: `TEST-${evidence.archivoId}`,
      };
    },
    save: async (input) => {
      saveCount++;
      if (fail) throw new Error('FALLO DE DEMOSTRACIÓN');
      remote = {
        initialized: true,
        records: [structuredClone(input.record)],
        relations: input.relations,
        wizards: { [input.record.id]: input.wizard },
        revisions: { [input.record.id]: input.expectedRevision + 1 },
      };
      return { revision: input.expectedRevision + 1, savedAt: new Date().toISOString() };
    },
  };
  const controller = () =>
    createPersistenceController({
      ...memory,
      api,
      readWizard: (id) => states.get(id) ?? wizard,
      restoreWizard: (id, w) => {
        states.set(id, w);
      },
    });
  return {
    memory,
    app,
    api,
    states,
    controller,
    setFail: (v: boolean) => {
      fail = v;
    },
    counts: () => ({ uploadCount, saveCount }),
  };
}

test('client uploads once, retains failed-save edits, retries, restores records, navigation and download URLs', async () => {
  const f = fixture();
  let c = f.controller();
  await c.initialize();
  const record = f.app.createDraft('pemp-equipment');
  f.app.updateResponse(record.id, 'PEMP-EQ-II-02', {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  const req = f.app
    .getRecord(record.id)!
    .requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-II-02')!;
  await f.app.attachEvidence(
    record.id,
    req.id,
    req.evidence[0].id,
    new File(['%PDF-TEST'], 'test.pdf', { type: 'application/pdf' }),
  );
  f.states.set(record.id, { step: 1, visited: 1, expanded: req.id, finalizedVersion: null });
  f.setFail(true);
  await assert.rejects(c.save(record.id), /FALLO/);
  assert.equal(f.memory.store.list().length, 1);
  assert.equal(c.hasUnsavedChanges(), true);
  assert.ok(f.app.getRecord(record.id)!.evidence[0].externalFileId);
  f.setFail(false);
  await Promise.all([c.save(record.id), c.save(record.id)]);
  assert.deepEqual(f.counts(), { uploadCount: 1, saveCount: 2 });
  assert.equal(c.hasUnsavedChanges(), false);
  f.memory.dispose();
  f.states.clear();
  c = f.controller();
  await c.initialize();
  assert.equal(f.memory.store.list().length, 1);
  const restored = f.memory.store.get(record.id)!;
  assert.equal(f.states.get(record.id)?.step, 1);
  assert.equal(
    f.memory.storage.getDownloadUrl(restored.evidence[0].archivoId),
    `/api/persistence/files/${restored.evidence[0].archivoId}`,
  );
  assert.equal(c.hasUnsavedChanges(), false);
});

test('edits during asynchronous save remain dirty; loading errors are not mistaken for an empty remote store', async () => {
  const f = fixture();
  const c = f.controller();
  await c.initialize();
  const draft = f.app.createDraft('pemp-operator');
  const save = f.api.save;
  f.api.save = async (input, csrf) => {
    f.app.updateData(draft.id, { name: 'CAMBIO POSTERIOR' });
    return save(input, csrf);
  };
  assert.match(await c.save(draft.id), /cambios posteriores/);
  assert.equal(c.hasUnsavedChanges(), true);
  f.api.load = async () => {
    throw new Error('No se pudo recuperar Sheets');
  };
  const retry = f.controller();
  await retry.initialize();
  assert.equal(retry.getStatus().phase, 'error');
  assert.equal(f.app.getRecord(draft.id)?.data.name, 'CAMBIO POSTERIOR');
});

test('Altina polling refreshes one saved dossier without replacing unrelated or in-flight edits', async () => {
  const f = fixture();
  const c = f.controller();
  await c.initialize();
  const record = f.app.createDraft('pemp-equipment');
  await c.save(record.id);
  const remote = structuredClone(f.memory.store.get(record.id)!);
  remote.status = 'Presentado';
  f.api.altina = async () => ({ record: remote, revision: 2, runs: [] });
  const other = f.app.createDraft('pemp-operator');
  f.app.updateData(other.id, { name: 'NO SOBRESCRIBIR' });
  await c.altina.refresh(record.id);
  assert.equal(f.memory.store.get(record.id)!.status, 'Presentado');
  assert.equal(f.memory.store.get(other.id)!.data.name, 'NO SOBRESCRIBIR');
  // A request already running when an edit occurs may update reports, never overwrite that edit.
  f.api.altina = async () => {
    f.memory.store.save({ ...f.memory.store.get(record.id)!, data: { model: 'CAMBIO LOCAL' } });
    return { record: remote, revision: 3, runs: [] };
  };
  await c.altina.refresh(record.id);
  assert.equal(f.memory.store.get(record.id)!.data.model, 'CAMBIO LOCAL');
  assert.equal(c.isRecordSaved(record.id), false);
});

test('saving waits for pending attachment preparation; II.3 survives persistence and reload without duplicate uploads', async () => {
  const f = fixture(),
    c = f.controller();
  await c.initialize();
  const r = f.app.createDraft('pemp-equipment');
  f.app.updateResponse(r.id, 'PEMP-EQ-II-03', { answer: 'Cumple', justification: '', extra: '' });
  const original = f.memory.storage.upload;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.memory.storage.upload = async (...args) => {
    await gate;
    return original(...args);
  };
  const attaching = f.app.attachEvidence(
    r.id,
    'PEMP-EQ-II-03',
    'program',
    new File(['PDF TEST'], 'program.pdf', { type: 'application/pdf' }),
  );
  let ready = false;
  const waiting = f.app.waitForAttachments(r.id).then(() => {
    ready = true;
  });
  await Promise.resolve();
  assert.equal(ready, false);
  release();
  await attaching;
  await waiting;
  await c.save(r.id);
  const saved = f.app.getRecord(r.id)!.evidence.find((e) => e.slotId === 'program')!;
  assert.ok(saved.externalFileId);
  assert.equal(c.isRecordSaved(r.id), true);
  await c.save(r.id);
  const reloaded = f.controller();
  await reloaded.initialize();
  const e = f.app.getRecord(r.id)!.evidence.find((e) => e.slotId === 'program')!;
  assert.equal(e.archivoId, saved.archivoId);
  assert.equal(e.externalFileId, saved.externalFileId);
});

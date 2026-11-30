import { evidenceSlots } from '../src/features/accreditations/domain/rules.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { createDocumentGenerationService } from '../src/features/accreditations/services/documents.ts';
import { remoteRepository } from '../src/features/accreditations/services/unavailable.ts';
import {
  readWizardSession,
  updateWizardSession,
  subscribeWizardSession,
} from '../src/features/accreditations/services/wizardSession.ts';
import {
  defaultPempCompatibilityPolicy,
  verifyQualification,
} from '../src/features/accreditations/domain/compatibility.ts';
import { fieldsFor } from '../src/features/accreditations/domain/fields.ts';
import type { Accreditation } from '../src/features/accreditations/domain/models.ts';

function validRecord(type: Accreditation['type']): Accreditation {
  const infrastructure = createMemoryInfrastructure();
  const service = createAccreditationService(infrastructure);
  const a = service.createDraft(type);
  for (const field of fieldsFor(type))
    a.data[field.key] =
      field.options?.[0] ??
      (field.type === 'number'
        ? '1'
        : field.type === 'date'
          ? '2026-01-01'
          : 'DATOS DE DEMOSTRACIÓN');
  a.data.identity = '12345678';
  a.data.brand = 'Marca prueba';
  a.data.model = 'Modelo prueba';
  a.data.certificateExpiry = '2099-12-31';
  a.status = 'Acreditado';
  a.validity = {
    accreditedAt: '2026-01-01',
    expiresAt: '2099-12-31',
    expiryPolicyConfirmed: true,
    approvedBy: 'test-reviewer',
    approvedAt: '2026-01-01',
  };
  a.compatibilityValidated = true;
  a.reviews = [
    {
      reviewerId: 'test-reviewer',
      reviewerName: 'Revisor de prueba',
      reviewerRole: 'ADMINISTRADOR',
      date: '2026-01-01',
      time: '12:00',
      decision: 'Aprobar',
      comments: 'DATOS DE DEMOSTRACIÓN',
      expedienteVersion: a.version,
    },
  ];
  for (const r of a.requirementsSnapshot) {
    a.responses[r.id] = {
      answer: 'Cumple',
      justification: '',
      extra: r.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
      ...(r.personalSystem
        ? { systemConfiguration: 'restraint' as const, declarationAccepted: true }
        : {}),
    };
    for (const slot of evidenceSlots(r, a.responses[r.id], a))
      a.evidence.push({
        expedienteId: a.id,
        requisitoId: r.id,
        slotId: slot.id,
        archivoId: crypto.randomUUID(),
        filename: 'test.pdf',
        mimeType: 'application/pdf',
        size: 1,
        uploadedBy: 'test',
        uploadedAt: '2026-01-01',
        storageProvider: 'test',
        version: 1,
        archived: false,
      });
  }
  return a;
}

test('application instances isolate state and expose stable observable snapshots', () => {
  const first = createMemoryInfrastructure();
  const second = createMemoryInfrastructure();
  const app = createAccreditationService(first);
  let emissions = 0;
  const unsubscribe = app.subscribe(() => emissions++);
  const initial = app.getSnapshot();
  assert.equal(initial, app.getSnapshot());
  const a = app.createDraft('pemp-equipment');
  assert.notEqual(initial, app.getSnapshot());
  assert.equal(emissions, 1);
  assert.equal(second.store.list().length, 0);
  app.updateData(a.id, { serial: 'PRUEBA' });
  assert.equal(app.getRecord(a.id)?.data.serial, 'PRUEBA');
  assert.equal(emissions, 2);
  unsubscribe();
  app.saveDraft(a.id);
  assert.equal(emissions, 2);
  first.dispose();
  second.dispose();
});

test('application enforces current response, slot and file format without relying on React', async () => {
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService(memory);
  const a = app.createDraft('pemp-equipment');
  await assert.rejects(
    app.attachEvidence(
      a.id,
      'PEMP-EQ-II-02',
      'manual',
      new File(['x'], 'test.pdf', { type: 'application/pdf' }),
    ),
    /no corresponde/,
  );
  app.updateResponse(a.id, 'PEMP-EQ-II-02', { answer: 'Cumple', justification: '', extra: '' });
  await assert.rejects(
    app.attachEvidence(
      a.id,
      'PEMP-EQ-II-02',
      'manual',
      new File(['x'], 'test.png', { type: 'image/png' }),
    ),
    /PDF/,
  );
  assert.equal(app.getRecord(a.id)?.evidence.length, 0);
  memory.dispose();
});

test('response changed during async upload rejects stale evidence and releases its binary', async () => {
  const memory = createMemoryInfrastructure();
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hasStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const storage = {
    ...memory.storage,
    upload: async (...args: Parameters<typeof memory.storage.upload>) => {
      const evidence = await memory.storage.upload(...args);
      started();
      await gate;
      return evidence;
    },
  };
  const app = createAccreditationService({ store: memory.store, storage });
  const a = app.createDraft('pemp-equipment');
  const rid = 'PEMP-EQ-II-01';
  app.updateResponse(a.id, rid, { answer: 'Cumple', justification: '', extra: '' });
  const upload = app.attachEvidence(
    a.id,
    rid,
    'certificate',
    new File(['x'], 'test.pdf', { type: 'application/pdf' }),
  );
  await hasStarted;
  app.updateResponse(a.id, rid, { answer: 'No cumple', justification: '', extra: '' });
  release();
  await assert.rejects(upload, /respuesta cambió/);
  assert.equal(app.getRecord(a.id)?.evidence.length, 0);
  assert.equal(memory.storage.listByRequirement(a.id, rid).length, 0);
  memory.dispose();
});

test('parallel replacements retain distinct evidence versions and only one active attachment', async () => {
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService(memory);
  const a = app.createDraft('pemp-equipment');
  const rid = 'PEMP-EQ-II-01';
  app.updateResponse(a.id, rid, { answer: 'Cumple', justification: '', extra: '' });
  await Promise.all([
    app.attachEvidence(
      a.id,
      rid,
      'certificate',
      new File(['a'], 'one.pdf', { type: 'application/pdf' }),
    ),
    app.attachEvidence(
      a.id,
      rid,
      'certificate',
      new File(['b'], 'two.pdf', { type: 'application/pdf' }),
    ),
  ]);
  const evidence = app.getRecord(a.id)!.evidence;
  assert.deepEqual(
    evidence.map((e) => e.version),
    [1, 2],
  );
  assert.equal(evidence.filter((e) => !e.archived).length, 1);
  assert.equal(memory.storage.getMetadata(evidence[0].archivoId)?.archived, true);
  memory.dispose();
});

test('storage failure leaves dossier unchanged and cannot attach another dossiers file', async () => {
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService({
    store: memory.store,
    storage: {
      ...memory.storage,
      upload: async () => {
        throw new Error('Provider unavailable');
      },
    },
  });
  const a = app.createDraft('pemp-equipment');
  app.updateResponse(a.id, 'PEMP-EQ-II-01', { answer: 'Cumple', justification: '', extra: '' });
  const version = app.getRecord(a.id)!.version;
  await assert.rejects(
    app.attachEvidence(
      a.id,
      'PEMP-EQ-II-01',
      'certificate',
      new File(['a'], 'test.pdf', { type: 'application/pdf' }),
    ),
    /Provider unavailable/,
  );
  assert.equal(app.getRecord(a.id)!.version, version);
  assert.equal(app.getRecord(a.id)?.status, 'Borrador');
  await assert.rejects(app.removeEvidence(a.id, 'unrelated-file'), /no pertenece/);
  memory.dispose();
});

test('wizard navigation state survives resubscription and is scoped to each dossier', () => {
  const id = crypto.randomUUID();
  const other = crypto.randomUUID();
  let first = 0;
  let second = 0;
  const stop = subscribeWizardSession(id, () => first++);
  const stopOther = subscribeWizardSession(other, () => second++);
  updateWizardSession(id, { step: 2, visited: 3, expanded: 'PEMP-EQ-III-10', finalizedVersion: 7 });
  const saved = readWizardSession(id);
  stop();
  assert.equal(readWizardSession(id), saved);
  assert.equal(readWizardSession(id).step, 2);
  assert.equal(readWizardSession(other).step, 0);
  assert.equal(first, 1);
  assert.equal(second, 0);
  const stopAgain = subscribeWizardSession(id, () => first++);
  updateWizardSession(id, { step: 2 });
  assert.equal(first, 1);
  stopAgain();
  stopOther();
});

test('configured restrictions cannot bypass baseline matching or accreditation validity', () => {
  const eq = validRecord('pemp-equipment');
  const op = validRecord('pemp-operator');
  assert.equal(verifyQualification(eq, op).result, 'HABILITADO');
  eq.operatingRestrictions = ['Restricción pendiente'];
  assert.equal(verifyQualification(eq, op).result, 'REQUIERE VALIDACIÓN TÉCNICA');
  const policy = {
    version: 'TEST-ONLY',
    evaluateRestrictions: () => ({ decision: 'compatible' as const, reasons: [] }),
  };
  assert.equal(verifyQualification(eq, op, policy).result, 'HABILITADO');
  op.data.model = 'Otro';
  assert.equal(verifyQualification(eq, op, policy).result, 'NO HABILITADO');
  op.data.model = eq.data.model;
  eq.status = 'Suspendido';
  assert.equal(verifyQualification(eq, op, policy).result, 'NO HABILITADO');
  assert.equal(defaultPempCompatibilityPolicy.version, 'PEMP-COMPATIBILITY-v1');
});

test('document service is injectable and blocks official output for invalid or unauthenticated dossiers', async () => {
  const authorized = createDocumentGenerationService({
    isAuthenticated: () => true,
    can: () => true,
  });
  const unauthorized = createDocumentGenerationService({
    isAuthenticated: () => false,
    can: () => false,
  });
  const valid = validRecord('pemp-equipment');
  await assert.rejects(unauthorized.generate(valid, true), /bloqueado/);
  valid.status = 'Borrador';
  await assert.rejects(authorized.generate(valid, true), /bloqueado/);
  valid.status = 'Acreditado';
  await assert.rejects(authorized.generate(valid, true), /pendiente de integración/);
});

test('permanent repository is an explicit unavailable port without a remote adapter', async () => {
  const a = validRecord('pemp-equipment');

  await assert.rejects(remoteRepository.reserveCode(a.type), /backend transaccional/);
  await assert.rejects(remoteRepository.save(a, a.version), /pendiente de integración/);
});

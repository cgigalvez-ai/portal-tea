import { verifyQualification } from '../src/features/accreditations/domain/compatibility.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Accreditation } from '../src/features/accreditations/domain/models.ts';
import {
  equipmentRequirements,
  operatorRequirements,
} from '../src/features/accreditations/domain/requirements.ts';
import {
  approvalBlockers,
  evidenceSlots,
  fileError,
  generalErrors,
  requirementErrors,
  summary,
} from '../src/features/accreditations/domain/rules.ts';
import {
  attachEvidence,
  authorization,
  createDraft,
  duplicate,
  listRelations,
  relate,
  store as repository,
  updateData,
  updateResponse,
} from '../src/features/accreditations/services/session.ts';
import { documents } from '../src/features/accreditations/services/session.ts';

// Isolated fixtures. Never imported by the application or shown as real data.
function accredited(type: Accreditation['type']): Accreditation {
  const r = createDraft(type);
  const now = '2026-10-26T12:00:00.000Z';
  r.data =
    type === 'pemp-equipment'
      ? {
          company: 'DATOS DE DEMOSTRACIÓN',
          site: 'Lima',
          registrant: 'Persona de prueba',
          identity: '12345678',
          position: 'Prueba',
          equipmentType: 'Tijera',
          group: 'Grupo A',
          pempType: 'Tipo 3',
          brand: 'Marca prueba',
          model: 'Modelo prueba',
          serial: 'SERIE-TEST',
          capacity: '200',
          height: '10',
        }
      : {
          company: 'DATOS DE DEMOSTRACIÓN',
          site: 'Lima',
          name: 'Operador de prueba',
          identity: '87654321',
          position: 'Prueba',
          registeredOn: '2026-10-26',
          scope: 'Grupo A Tipo 3 Marca prueba Modelo prueba',
          group: 'Grupo A',
          pempType: 'Tipo 3',
          brand: 'Marca prueba',
          model: 'Modelo prueba',
        };
  r.status = 'Acreditado';
  r.validity = {
    accreditedAt: '2026-01-01',
    expiresAt: '2099-12-31',
    expiryPolicyConfirmed: true,
    approvedBy: 'test-reviewer',
    approvedAt: now,
  };
  r.compatibilityValidated = true;
  r.reviews = [
    {
      reviewerId: 'test-reviewer',
      reviewerName: 'Revisor de prueba',
      reviewerRole: 'ADMINISTRADOR',
      date: '2026-10-26',
      time: '12:00',
      decision: 'Aprobar',
      comments: 'DATOS DE DEMOSTRACIÓN',
      expedienteVersion: r.version,
    },
  ];
  for (const req of r.requirementsSnapshot) {
    r.responses[req.id] = {
      answer: 'Cumple',
      justification: '',
      extra: req.extra === 'anchor' ? 'Por debajo del anillo dorsal del arnés' : '',
      ...(req.personalSystem
        ? { systemConfiguration: 'restraint' as const, declarationAccepted: true }
        : {}),
    };
    for (const slot of evidenceSlots(req, r.responses[req.id], r))
      r.evidence.push({
        expedienteId: r.id,
        requisitoId: req.id,
        slotId: slot.id,
        archivoId: crypto.randomUUID(),
        filename: 'fixture.pdf',
        mimeType: 'application/pdf',
        size: 10,
        uploadedBy: 'test',
        uploadedAt: now,
        storageProvider: 'test',
        version: 1,
        archived: false,
      });
  }
  return r;
}
test('catalog is versioned, has 18 equipment requirements and one operator requirement; no IV.16', () => {
  assert.equal(equipmentRequirements.requirements.length, 18);
  assert.equal(new Set(equipmentRequirements.requirements.map((r) => r.id)).size, 18);
  assert.equal(operatorRequirements.requirements.length, 1);
  assert.ok(!equipmentRequirements.requirements.some((r) => r.id.includes('IV-16')));
});
test('manufacturer manual requires both independent evidence slots', () => {
  const a = accredited('pemp-equipment');
  const r = a.requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-II-02')!;
  a.evidence = a.evidence.filter((e) => e.slotId !== 'manual-photo');
  assert.equal(requirementErrors(a, r).length, 1);
  assert.equal(summary(a).missingEvidence, 1);
});
test('No cumple hides evidence and blocks accreditation', () => {
  const a = accredited('pemp-equipment');
  const r = a.requirementsSnapshot[0];
  a.responses[r.id].answer = 'No cumple';
  assert.deepEqual(evidenceSlots(r, a.responses[r.id]), []);
  assert.ok(approvalBlockers(a).includes('Existen requisitos No cumple.'));
});
test('No aplica only permitted slots, modification justification, factory exception age and evidence', () => {
  const a = accredited('pemp-equipment');
  const factory = a.requirementsSnapshot[0];
  a.responses[factory.id] = { answer: 'No aplica', extra: '2000-01-01', justification: 'Nueva' };
  assert.ok(requirementErrors(a, factory).some((e) => e.includes('menor de un año')));
  const modification = a.requirementsSnapshot.find((r) => r.id === 'PEMP-EQ-II-05')!;
  a.responses[modification.id] = { answer: 'No aplica', extra: '', justification: '' };
  assert.deepEqual(evidenceSlots(modification, a.responses[modification.id]), []);
  assert.ok(requirementErrors(a, modification).length);
  a.responses[modification.id].justification = 'Sin modificaciones';
  assert.deepEqual(requirementErrors(a, modification), []);
  const manual = a.requirementsSnapshot[1];
  a.responses[manual.id] = { answer: 'No aplica', extra: '', justification: 'Test' };
  assert.ok(requirementErrors(a, manual).some((e) => e.includes('no está permitido')));
});
test('anchor position, mandatory fields and positive numeric values are validated', () => {
  const a = accredited('pemp-equipment');
  a.data.capacity = '-1';
  a.data.identity = 'abc';
  a.data.serial = '';
  assert.ok(generalErrors(a).capacity);
  assert.ok(generalErrors(a).identity);
  assert.ok(generalErrors(a).serial);
  const anchor = a.requirementsSnapshot.find((r) => r.extra === 'anchor')!;
  a.responses[anchor.id].extra = '';
  assert.ok(requirementErrors(a, anchor).length);
});
test('file validation checks MIME, extension, size and per-slot format', () => {
  assert.equal(fileError({ name: 'manual.pdf', type: 'application/pdf', size: 100 }, 'pdf'), '');
  assert.ok(fileError({ name: 'evil.exe', type: 'application/pdf', size: 100 }));
  assert.ok(fileError({ name: 'image.png', type: 'image/png', size: 100 }, 'pdf'));
  assert.ok(fileError({ name: 'manual.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 }));
  assert.ok(fileError({ name: 'manual.pdf', type: 'application/pdf', size: 0 }));
});
test('authorization and official document generation are blocked without backend', async () => {
  const a = accredited('pemp-equipment');
  assert.equal(authorization.isAuthenticated(), false);
  assert.equal(authorization.can('ADMINISTRADOR', 'Aprobar'), false);
  await assert.rejects(documents.generate(a, true), /bloqueado/);
});
test('qualification requires accreditation, validity, complete scope and validated compatibility', () => {
  const eq = accredited('pemp-equipment');
  const op = accredited('pemp-operator');
  assert.equal(verifyQualification(eq, op).result, 'HABILITADO');
  op.status = 'Suspendido';
  assert.equal(verifyQualification(eq, op).result, 'NO HABILITADO');
  op.status = 'Acreditado';
  op.validity!.expiresAt = '2000-01-01';
  assert.equal(verifyQualification(eq, op).result, 'NO HABILITADO');
  op.validity!.expiresAt = '2099-12-31';
  op.data.group = 'Grupo B';
  assert.equal(verifyQualification(eq, op).result, 'NO HABILITADO');
  op.data.group = 'Grupo A';
  op.data.brand = '';
  assert.equal(verifyQualification(eq, op).result, 'REQUIERE VALIDACIÓN TÉCNICA');
  op.data.brand = 'Marca prueba';
  op.compatibilityValidated = false;
  assert.equal(verifyQualification(eq, op).result, 'REQUIERE VALIDACIÓN TÉCNICA');
});
test('human review must be current and authorized; missing evidence and observations block', () => {
  const a = accredited('pemp-equipment');
  assert.deepEqual(approvalBlockers(a), []);
  a.reviews[0].reviewerRole = 'SOLICITANTE';
  assert.ok(approvalBlockers(a).includes('Revisión humana autorizada pendiente.'));
  a.reviews[0].reviewerRole = 'ADMINISTRADOR';
  a.version++;
  assert.ok(approvalBlockers(a).length);
  a.version--;
  a.observations = [{ id: 'test', text: 'Pendiente', resolved: false }];
  assert.ok(approvalBlockers(a).includes('Hay observaciones pendientes.'));
});
test('evidence replacement and changed answers preserve versions and history', async () => {
  const a = createDraft('pemp-equipment');
  const rid = 'PEMP-EQ-II-01';
  updateResponse(a.id, rid, { answer: 'Cumple', justification: '', extra: '' });
  await attachEvidence(
    a.id,
    rid,
    'certificate',
    new File(['first'], 'one.pdf', { type: 'application/pdf' }),
  );
  await attachEvidence(
    a.id,
    rid,
    'certificate',
    new File(['second'], 'two.pdf', { type: 'application/pdf' }),
  );
  let current = repository.get(a.id)!;
  assert.equal(current.evidence.length, 2);
  assert.equal(current.evidence.filter((e) => !e.archived).length, 1);
  assert.equal(current.evidence[1].version, 2);
  updateResponse(a.id, rid, { answer: 'No cumple', justification: '', extra: '' });
  current = repository.get(a.id)!;
  assert.ok(current.evidence.every((e) => e.archived));
  assert.ok(current.history.length >= 5);
  assert.equal(current.responses[rid].expedienteId, a.id);
});
test('duplicates normalize identity/serial and relationships do not change states', () => {
  const a = createDraft('pemp-operator');
  updateData(a.id, { identity: 'AB12345' });
  const b = createDraft('pemp-operator');
  assert.equal(duplicate({ ...b, data: { identity: ' ab12345 ' } })?.id, a.id);
  const eq = createDraft('pemp-equipment');
  const oldEq = eq.status;
  const oldOp = a.status;
  relate(eq.id, a.id);
  assert.equal(listRelations(eq.id).length, 1);
  relate(eq.id, a.id);
  assert.equal(listRelations(eq.id).length, 1);
  assert.equal(repository.get(eq.id)?.status, oldEq);
  assert.equal(repository.get(a.id)?.status, oldOp);
  assert.equal(eq.code, undefined);
});

test('submitted edits retain prior responses/evidence and audit detail', () => {
  const a = createDraft('pemp-equipment');
  a.status = 'Presentado';
  a.responses['PEMP-EQ-II-01'] = { answer: 'Cumple', justification: '', extra: '' };
  repository.save(a);
  updateResponse(a.id, 'PEMP-EQ-II-01', { answer: 'No cumple', justification: '', extra: '' });
  const result = repository.get(a.id)!;
  assert.equal(result.submittedSnapshots?.[0].responses['PEMP-EQ-II-01'].answer, 'Cumple');
  assert.ok(result.history.at(-1)?.detail?.includes('No cumple'));
});

test('equipment duplicates use normalized brand/model/serial; relation keeps evaluated version', () => {
  const a = createDraft('pemp-equipment');
  updateData(a.id, { brand: 'Marca QA', model: 'Modelo QA', serial: 'QA-200' });
  const b = createDraft('pemp-equipment');
  assert.equal(
    duplicate({ ...b, data: { brand: ' marca qa ', model: 'modelo qa', serial: 'qa-200' } })?.id,
    a.id,
  );
  const op = createDraft('pemp-operator');
  const version = repository.get(a.id)!.version;
  relate(a.id, op.id);
  assert.equal(repository.get(a.id)!.version, version);
});

test('guided equipment wizard has exactly five stages and preserves every requirement once', async () => {
  const { wizardSteps, stepErrors, formCompletion } =
    await import('../src/features/accreditations/domain/wizard.ts');
  const a = createDraft('pemp-equipment');
  const steps = wizardSteps(a);
  assert.deepEqual(
    steps.map((s) => s.label),
    ['Datos', 'Equipo', 'Emergencias', 'Protección', 'Revisión'],
  );
  assert.deepEqual(
    steps.map((s) => s.requirements.length),
    [0, 9, 7, 2, 0],
  );
  const ids = steps.flatMap((s) => s.requirements.map((r) => r.id));
  assert.equal(ids.length, 18);
  assert.equal(new Set(ids).size, 18);
  assert.deepEqual([...ids].sort(), a.requirementsSnapshot.map((r) => r.id).sort());
  assert.ok(stepErrors(a, steps[0], 0).length > 0);
  assert.ok(stepErrors(a, steps[1], 1).length > 0);
  assert.equal(formCompletion(a).complete, 0);
  const full = accredited('pemp-equipment');
  assert.equal(formCompletion(full).complete, formCompletion(full).total);
  full.responses['PEMP-EQ-II-01'].answer = 'No cumple';
  assert.equal(formCompletion(full).complete, formCompletion(full).total);
  assert.ok(approvalBlockers(full).length > 0);
});

test('guided operator wizard retains fields and mandatory certificate in two stages', async () => {
  const { wizardSteps } = await import('../src/features/accreditations/domain/wizard.ts');
  const steps = wizardSteps(createDraft('pemp-operator'));
  assert.deepEqual(
    steps.map((s) => s.label),
    ['Datos', 'Revisión'],
  );
  assert.equal(steps[0].requirements[0].id, 'PEMP-OP-01');
});

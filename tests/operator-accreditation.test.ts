import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentFixture } from './fixtures/equipment.ts';
import { approveEquipment } from '../src/features/accreditations/domain/equipmentApproval.ts';
import {
  approveOperator,
  operatorApprovalBlockers,
  requestedEquipmentIds,
  trainingScopes,
} from '../src/features/accreditations/domain/operatorApproval.ts';
import {
  applyPilotCommand,
  type PilotCommand,
} from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { fieldsFor } from '../src/features/accreditations/domain/fields.ts';
import { pilotSummary, validityIssue } from '../src/features/accreditations/domain/rules.ts';
import { verifyQualification } from '../src/features/accreditations/domain/compatibility.ts';
import { validateDraft } from '../server/schema.mjs';
const now = '2026-11-28T15:00:00Z';
const actor = {
  subject: 'TEST-OWNER',
  email: 'qa@example.test',
  name: 'QA',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
const command = (action: string) => ({ id: crypto.randomUUID(), action, text: '' }) as PilotCommand;
function fixture(expiry = '') {
  const equipment = approveEquipment(
    equipmentFixture(),
    { id: crypto.randomUUID(), action: 'acreditar-equipo', text: '' },
    actor,
    'PEMP-2026-123',
    now,
  );
  const app = createAccreditationService(createMemoryInfrastructure()),
    draft = app.createDraft('pemp-operator');
  for (const f of fieldsFor(draft.type))
    draft.data[f.key] = f.options?.[0] ?? (f.type === 'date' ? '' : 'DATOS DE DEMOSTRACIÓN');
  Object.assign(draft.data, {
    registeredOn: '2026-11-28',
    identity: '12345678',
    brand: '',
    model: '',
    scope: equipment.data.equipmentType,
    group: equipment.data.group,
    pempType: equipment.data.pempType,
    certificateExpiry: expiry,
    targetEquipmentIds: JSON.stringify([equipment.id]),
  });
  draft.evidence = [
    {
      ...equipment.evidence[0],
      archivoId: crypto.randomUUID(),
      expedienteId: draft.id,
      requisitoId: 'PEMP-OP-01',
      slotId: 'competence',
      filename: 'capacitacion.pdf',
    },
  ];
  const presented = applyPilotCommand(draft, command('presentar'), actor, now, () =>
    crypto.randomUUID(),
  );
  const reviewing = applyPilotCommand(presented, command('iniciar-revision'), actor, now, () =>
    crypto.randomUUID(),
  );
  return { equipment, draft, presented, reviewing };
}
test('operator certificate is mandatory even in pilot; no self-declared Cumple is needed', () => {
  const { draft } = fixture();
  assert.deepEqual(draft.responses, {});
  assert.equal(pilotSummary(draft).errors.length, 0);
  draft.evidence = [];
  assert.ok(pilotSummary(draft).errors.some((e) => e.startsWith('Evidencia pendiente')));
  assert.throws(
    () => applyPilotCommand(draft, command('presentar'), actor, now, () => crypto.randomUUID()),
    /Completa/,
  );
});
test('operator is accredited directly, indefinitely when certificate has no expiry, with explicit equipo-specific authorization', () => {
  const { equipment, reviewing } = fixture();
  const op: Extract<PilotCommand, { action: 'acreditar-operador' }> = {
    id: crypto.randomUUID(),
    action: 'acreditar-operador',
  };
  const approved = approveOperator(reviewing, [equipment], op, actor, now);
  assert.equal(approved.status, 'Acreditado');
  assert.equal(approved.validity!.expiresAt, undefined);
  assert.equal(approved.validity!.expiryPolicyConfirmed, true);
  assert.equal(approved.code, undefined);
  assert.equal(approved.operatorAuthorizations![0].equipmentId, equipment.id);
  assert.equal(approved.operatorAuthorizations![0].approvedBy, actor.subject);
  assert.equal(approved.documents.length, 0);
  assert.equal(approved.reviews.length, 1);
  assert.doesNotThrow(() => validateDraft(approved));
  assert.equal(validityIssue(approved), '');
  assert.equal(verifyQualification(equipment, approved).result, 'HABILITADO');
  assert.deepEqual(approveOperator(approved, [equipment], op, actor, now), approved);
});
test('certificate expiry is respected and expired certification cannot be approved', () => {
  const f = fixture('2027-06-01');
  const approved = approveOperator(
    f.reviewing,
    [f.equipment],
    { id: crypto.randomUUID(), action: 'acreditar-operador' },
    actor,
    now,
  );
  assert.equal(approved.validity!.expiresAt, '2027-06-01T23:59:59.999-05:00');
  assert.match(validityIssue(approved, '2027-06-02'), /vencid/);
  const old = fixture('2020-01-01');
  assert.ok(
    operatorApprovalBlockers(old.reviewing, [old.equipment]).some((s) => s.includes('vencido')),
  );
});
test('association is required and a draft, expired, suspended or missing equipment cannot authorize an operator', () => {
  const { equipment, reviewing } = fixture();
  for (const status of ['Borrador', 'Suspendido', 'Vencido'] as const)
    assert.ok(operatorApprovalBlockers(reviewing, [{ ...equipment, status }]).length);
  assert.ok(operatorApprovalBlockers(reviewing, []).some((e) => e.includes('no está disponible')));
  reviewing.data.targetEquipmentIds = '[]';
  assert.ok(operatorApprovalBlockers(reviewing, [equipment]).some((s) => s.includes('al menos')));
});
test('different scope, model, brand or restrictions block approval; multiple certificate combinations remain exact', () => {
  const { equipment, reviewing } = fixture();
  for (const [key, value] of [
    ['group', 'Grupo B'],
    ['brand', 'MARCA DISTINTA'],
    ['model', 'OTRO MODELO'],
    ['scope', 'Tijera'],
  ]) {
    const r = structuredClone(reviewing);
    r.data[key] = value;
    assert.ok(operatorApprovalBlockers(r, [equipment]).length);
  }
  const scopes = [
    { group: 'Grupo A', pempType: 'Tipo 1' },
    { group: 'Grupo B', pempType: 'Tipo 2' },
  ];
  reviewing.data.trainingScopes = JSON.stringify(scopes);
  assert.deepEqual(trainingScopes(reviewing.data), scopes);
  assert.deepEqual(requestedEquipmentIds({ targetEquipmentIds: '["one","one","two"]' }), [
    'one',
    'two',
  ]);
  assert.deepEqual(requestedEquipmentIds({ targetEquipmentIds: 'invalid' }), []);
});
test('operator approval requires authorized reviewer, human start, immutable presentation and resolved observations', () => {
  const { equipment, reviewing, presented } = fixture();
  const op = { id: crypto.randomUUID(), action: 'acreditar-operador' } as const;
  assert.throws(
    () => approveOperator(reviewing, [equipment], op, { ...actor, canReviewPilot: false }, now),
    /autorizada/,
  );
  assert.throws(
    () =>
      approveOperator(reviewing, [equipment], op, { ...actor, allowSelfReviewPilot: false }, now),
    /propio/,
  );
  assert.throws(() => approveOperator(presented, [equipment], op, actor, now), /Inicia/);
  reviewing.data.name = 'ALTERADO';
  assert.throws(() => approveOperator(reviewing, [equipment], op, actor, now), /presentación/);
  const fresh = fixture();
  fresh.reviewing.observations.push({ id: crypto.randomUUID(), text: 'Corregir', resolved: false });
  assert.throws(
    () => approveOperator(fresh.reviewing, [fresh.equipment], op, actor, now),
    /observaciones/,
  );
});
test('queries never habilitate an unassociated equipment; expiry, suspension and changed approval are re-evaluated live', () => {
  const { equipment, reviewing } = fixture();
  const approved = approveOperator(
    reviewing,
    [equipment],
    { id: crypto.randomUUID(), action: 'acreditar-operador' },
    actor,
    now,
  );
  assert.equal(
    verifyQualification({ ...equipment, id: crypto.randomUUID() }, approved).result,
    'NO HABILITADO',
  );
  assert.equal(
    verifyQualification({ ...equipment, status: 'Suspendido' }, approved).result,
    'NO HABILITADO',
  );
  assert.equal(
    verifyQualification(
      { ...equipment, validity: { ...equipment.validity!, expiresAt: '2020-01-01' } },
      approved,
    ).result,
    'NO HABILITADO',
  );
  assert.equal(
    verifyQualification({ ...equipment, code: 'PEMP-2026-124' }, approved).result,
    'REQUIERE VALIDACIÓN TÉCNICA',
  );
  assert.equal(approved.status, 'Acreditado');
});

test('one operator can be authorized for multiple individually accredited equipment without granting general fleet authorization', () => {
  const { equipment, draft } = fixture();
  const second = approveEquipment(
    equipmentFixture(),
    { id: crypto.randomUUID(), action: 'acreditar-equipo', text: '' },
    actor,
    'PEMP-2026-124',
    now,
  );
  draft.data.targetEquipmentIds = JSON.stringify([equipment.id, second.id]);
  const presented = applyPilotCommand(draft, command('presentar'), actor, now, () =>
    crypto.randomUUID(),
  );
  const reviewing = applyPilotCommand(presented, command('iniciar-revision'), actor, now, () =>
    crypto.randomUUID(),
  );
  const approved = approveOperator(
    reviewing,
    [equipment, second],
    { id: crypto.randomUUID(), action: 'acreditar-operador' },
    actor,
    now,
  );
  assert.equal(approved.operatorAuthorizations!.length, 2);
  assert.equal(verifyQualification(equipment, approved).result, 'HABILITADO');
  assert.equal(verifyQualification(second, approved).result, 'HABILITADO');
  assert.equal(
    verifyQualification({ ...second, status: 'Suspendido' }, approved).result,
    'NO HABILITADO',
  );
  assert.equal(verifyQualification(equipment, approved).result, 'HABILITADO');
});

test('equipment pilot keeps optional attachments; operator legacy No cumple is cleared only when the certificate is explicitly replaced', async () => {
  const equipment = equipmentFixture();
  equipment.evidence = [];
  assert.equal(pilotSummary(equipment).errors.length, 0);
  const app = createAccreditationService(createMemoryInfrastructure()),
    operator = app.createDraft('pemp-operator');
  app.updateResponse(operator.id, 'PEMP-OP-01', {
    answer: 'No cumple',
    justification: '',
    extra: '',
  });
  await app.attachEvidence(
    operator.id,
    'PEMP-OP-01',
    'competence',
    new File(['%PDF-1.4\nQA'], 'capacitacion.pdf', { type: 'application/pdf' }),
  );
  assert.equal(app.getRecord(operator.id)!.responses['PEMP-OP-01'].answer, undefined);
  assert.equal(app.getRecord(operator.id)!.evidence.filter((e) => !e.archived).length, 1);
});

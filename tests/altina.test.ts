import test from 'node:test';
import assert from 'node:assert/strict';
import {
  altinaEvaluators,
  deterministicAltinaResult,
  evaluatorEvidence,
} from '../src/features/accreditations/domain/altinaEvaluators.ts';
import type { AltinaDocumentAssessment } from '../src/features/accreditations/domain/altina.ts';
import { equipmentFixture } from './fixtures/equipment.ts';
const today = '2026-11-07';
function assessment(evidenceId: string): AltinaDocumentAssessment {
  return {
    evidenceId,
    legible: true,
    matchesDocumentType: true,
    brand: 'JLG',
    model: '450AJ',
    serial: '000123-O',
    issuedOn: '2026-10-01',
    analyzed: false,
    showsPhysicalManual: true,
    showsManualOnEquipment: true,
    showsPempBasket: true,
    showsAccess: true,
    showsDoor: true,
  };
}
function material(index: number) {
  const snapshot = equipmentFixture().submittedSnapshots![0];
  Object.assign(snapshot.data, { brand: 'JLG', model: '450AJ', serial: '000123-O' });
  const evaluator = altinaEvaluators[index];
  const evidence = evaluatorEvidence(evaluator, snapshot);
  return {
    snapshot,
    evaluator,
    evidence,
    assessments: evidence.map((e) => assessment(e.archivoId)),
  };
}
test('Altina exact comparison keeps serial leading zeroes and O distinct from 0; unknown or illegible critical data is insufficient', () => {
  const { snapshot, evaluator, evidence, assessments } = material(0);
  assessments[0].brand = ' jlg ';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Prevalidación conforme',
  );
  assessments[0].serial = '123-O';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Subsanación requerida',
  );
  assessments[0].serial = '000123-0';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Subsanación requerida',
  );
  assessments[0].serial = undefined;
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Información insuficiente',
  );
  assessments[0].serial = '000123-O';
  assessments[0].legible = null;
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Información insuficiente',
  );
});
test('Altina date checks separate invalid dates, expiry, future emission and the new-equipment factory exception', () => {
  const { snapshot, evaluator, evidence, assessments } = material(0);
  assessments[0].issuedOn = '2026-99-01';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Información insuficiente',
  );
  assessments[0].issuedOn = '2026-12-01';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Subsanación requerida',
  );
  assessments[0].issuedOn = '2025-11-01';
  assessments[0].expiresOn = '2026-11-01';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Subsanación requerida',
  );
  const response = snapshot.responses[evaluator.requirementId];
  response.answer = 'No aplica';
  response.justification = 'Equipo nuevo con certificado de fábrica';
  response.extra = '2026-09-01';
  evidence[0].slotId = 'factory';
  assessments[0].issuedOn = undefined;
  assessments[0].expiresOn = undefined;
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Prevalidación conforme',
  );
  response.extra = '2025-01-01';
  assert.equal(
    evaluator.evaluate(snapshot, evidence, assessments, today).outcome,
    'Subsanación requerida',
  );
});
test('Altina requires the manual and photo separately and limits the basket photograph to visible elements', () => {
  const manual = material(1);
  assert.equal(deterministicAltinaResult(manual.evaluator, manual.snapshot), undefined);
  manual.snapshot.evidence = manual.snapshot.evidence.filter((e) => e.slotId !== 'manual-photo');
  assert.equal(
    deterministicAltinaResult(manual.evaluator, manual.snapshot)?.outcome,
    'Subsanación requerida',
  );
  const photo = material(2);
  assert.equal(
    photo.evaluator.evaluate(photo.snapshot, photo.evidence, photo.assessments, today).outcome,
    'Prevalidación conforme',
  );
  photo.assessments[0].showsAccess = null;
  assert.equal(
    photo.evaluator.evaluate(photo.snapshot, photo.evidence, photo.assessments, today).outcome,
    'Información insuficiente',
  );
  photo.assessments[0].showsAccess = true;
  photo.assessments[0].showsDoor = false;
  assert.equal(
    photo.evaluator.evaluate(photo.snapshot, photo.evidence, photo.assessments, today).outcome,
    'Subsanación requerida',
  );
  assert.ok(photo.evaluator.humanChecks.some((t) => t.includes('físicamente')));
  assert.ok(
    !Object.values(photo.evaluator.photoChecks ?? {})
      .flat()
      .some((k) => k.toLowerCase().includes('automatic')),
  );
});

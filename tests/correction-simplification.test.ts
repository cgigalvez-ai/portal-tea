import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentFixture } from './fixtures/equipment.ts';
import { applyPilotCommand } from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { correctionChanges } from '../src/features/accreditations/domain/correctionChanges.ts';
import { equipmentApprovalBlockers } from '../src/features/accreditations/domain/equipmentApproval.ts';
import { statusTone, visibleStatus } from '../src/features/accreditations/domain/display.ts';
const actor = {
  subject: 'TEST-OWNER',
  email: 'qa@example.test',
  name: 'QA',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
};
const now = '2026-11-16T15:00:00Z';
const command = (action: string, extra = {}) => ({ id: crypto.randomUUID(), action, ...extra });
const apply = (
  record: ReturnType<typeof equipmentFixture>,
  op: ReturnType<typeof command>,
  user = actor,
) =>
  applyPilotCommand(record, op as Parameters<typeof applyPilotCommand>[1], user, now, () =>
    crypto.randomUUID(),
  );
test('corrections submit without comments; automatic diff is immutable, idempotent and never resolves or accredits', () => {
  const record = equipmentFixture();
  const observed = apply(
    record,
    command('observar', { text: 'Reemplaza la foto de acceso.', requirementId: 'PEMP-EQ-II-06' }),
  );
  const baseline = JSON.stringify(observed.submittedSnapshots);
  const file = observed.evidence.find((e) => e.requisitoId === 'PEMP-EQ-II-06')!;
  file.archived = true;
  observed.evidence.push({
    ...file,
    archivoId: crypto.randomUUID(),
    version: file.version + 1,
    filename: 'puerta-corregida.jpg',
    archived: false,
  });
  observed.version++;
  const op = command('presentar');
  const sent = apply(observed, op);
  assert.equal(sent.status, 'Subsanación presentada');
  assert.equal(sent.code, undefined);
  assert.equal(sent.observations[0].resolved, false);
  const reply = sent.observations[0].reply!;
  assert.equal(reply.automatic, true);
  assert.equal(reply.text, '');
  assert.equal(reply.actor.subject, actor.subject);
  assert.equal(reply.version, sent.version);
  assert.ok(reply.changes!.some((s) => s.includes('puerta-corregida.jpg')));
  assert.equal(JSON.stringify(observed.submittedSnapshots), baseline);
  assert.equal(sent.submittedSnapshots!.length, observed.submittedSnapshots!.length + 1);
  assert.deepEqual(apply(sent, op), sent);
  assert.throws(
    () => apply(observed, command('presentar'), { ...actor, subject: 'OTHER' }),
    /solicitante/,
  );
  const reviewing = apply(sent, command('iniciar-revision'));
  assert.throws(
    () =>
      apply(reviewing, command('resolver', { observationId: sent.observations[0].id, text: '' }), {
        ...actor,
        canReviewPilot: false,
      }),
    /autorizada/,
  );
  const resolved = apply(
    reviewing,
    command('resolver', { observationId: sent.observations[0].id, text: '' }),
  );
  assert.equal(resolved.observations[0].resolved, true);
  assert.equal(resolved.observations[0].resolution!.text, '');
  assert.equal(resolved.status, 'En revisión humana');
  assert.equal(resolved.code, undefined);
  resolved.evidence = resolved.evidence.filter((e) => e.requisitoId !== 'PEMP-EQ-II-06');
  assert.ok(equipmentApprovalBlockers(resolved).some((s) => s.includes('Evidencia pendiente')));
});
test('unchanged submission is recorded without inventing modifications; diff ignores declaration timestamps and retained files', () => {
  const initial = equipmentFixture();
  const observed = apply(
    initial,
    command('observar', {
      text: 'Comprueba el archivo existente.',
      requirementId: 'PEMP-EQ-II-06',
    }),
  );
  assert.deepEqual(correctionChanges(observed), []);
  const sent = apply(observed, command('presentar'));
  assert.deepEqual(sent.observations[0].reply!.changes, []);
  observed.responses['PEMP-EQ-II-06'].declaredAt = now;
  assert.deepEqual(correctionChanges(observed), []);
  observed.data.model = 'MODELO CORREGIDO';
  assert.ok(correctionChanges(observed).some((s) => s.includes('Modelo')));
});
test('compact list status colors use semantic states, including expiry, without inventing accreditation codes', () => {
  const r = equipmentFixture();
  r.status = 'Acreditado';
  r.validity = { expiresAt: '2020-01-01T00:00:00Z' };
  assert.equal(visibleStatus(r), 'Vencido');
  assert.equal(statusTone(visibleStatus(r)), 'danger');
  assert.equal(statusTone('Acreditado'), 'success');
  assert.equal(statusTone('En revisión'), 'warning');
  assert.equal(statusTone('Borrador'), 'neutral');
  assert.equal(statusTone('Suspendido'), 'danger');
});

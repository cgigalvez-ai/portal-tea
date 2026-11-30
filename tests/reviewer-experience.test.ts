import test from 'node:test';
import assert from 'node:assert/strict';
import { equipmentFixture } from './fixtures/equipment.ts';
import {
  applyPilotCommand,
  type PilotCommand,
} from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { reviewDecisionSummary } from '../src/features/accreditations/domain/reviewDecisions.ts';
import {
  equipmentApprovalBlockers,
  approveEquipment,
} from '../src/features/accreditations/domain/equipmentApproval.ts';
const actor = {
  subject: 'TEST-OWNER',
  name: 'QA',
  email: 'qa@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
let tick = 0;
function apply(
  record: ReturnType<typeof equipmentFixture>,
  command: Omit<PilotCommand, 'id'> | object,
) {
  return applyPilotCommand(
    record,
    { id: crypto.randomUUID(), ...command } as PilotCommand,
    actor,
    new Date(Date.UTC(2026, 10, 28, 12, 0, ++tick)).toISOString(),
    () => crypto.randomUUID(),
  );
}
function corrections() {
  const original = equipmentFixture();
  let r = apply(original, {
    action: 'observar',
    text: 'Revisar evidencia',
    observations: [
      { requirementId: 'PEMP-EQ-II-01', text: 'Renueva el certificado de operatividad.' },
      { requirementId: 'PEMP-EQ-II-06', text: 'Muestra la puerta de acceso completa.' },
    ],
  });
  r = apply(r, { action: 'presentar' });
  return apply(r, { action: 'iniciar-revision' });
}
test('review summary distinguishes unreviewed, corrected and returned; preview does not mutate or authorize accreditation', () => {
  const r = corrections();
  const [first, second] = r.observations;
  const original = JSON.stringify(r);
  const pending = reviewDecisionSummary(r, {}, []);
  assert.equal(pending.unreviewed.length, 2);
  const mixed = reviewDecisionSummary(
    r,
    {
      [first.id]: { kind: 'corrected' },
      [second.id]: { kind: 'return', text: 'La foto todavía no muestra el acceso.' },
    },
    [],
  );
  assert.equal(mixed.unreviewed.length, 0);
  assert.equal(mixed.corrected.length, 1);
  assert.equal(mixed.outgoing.length, 1);
  assert.equal(mixed.outgoing[0].observationId, second.id);
  assert.equal(JSON.stringify(r), original);
  assert.ok(equipmentApprovalBlockers(r).some((s) => s.includes('observaciones')));
  const accepted = reviewDecisionSummary(
    r,
    { [first.id]: { kind: 'corrected' }, [second.id]: { kind: 'corrected' } },
    [],
  );
  assert.equal(accepted.outgoing.length, 0);
  assert.equal(accepted.unreviewed.length, 0);
  assert.equal(equipmentApprovalBlockers(accepted.preview).length, 0);
  assert.throws(
    () =>
      approveEquipment(
        r,
        { id: crypto.randomUUID(), action: 'acreditar-equipo', text: '' },
        actor,
        'PEMP-2026-005',
        new Date().toISOString(),
      ),
    /observaciones/,
  );
});
test('return an existing subsanation without duplicating observation, preserve original finding and previous replies on resubmission', () => {
  let r = corrections();
  const [first, second] = r.observations;
  const originalText = second.text;
  r = apply(r, { action: 'resolver', observationId: first.id, text: '' });
  const op: PilotCommand = {
    id: crypto.randomUUID(),
    action: 'observar',
    text: 'Se requiere otra corrección',
    observations: [
      {
        observationId: second.id,
        requirementId: second.requirementId,
        text: 'Reemplaza la foto: el acceso sigue fuera de encuadre.',
      },
    ],
  };
  r = applyPilotCommand(r, op, actor, '2026-11-28T13:00:00Z', () => crypto.randomUUID());
  assert.equal(r.status, 'Observado');
  assert.equal(r.observations.length, 2);
  assert.equal(r.observations[0].resolved, true);
  assert.equal(r.observations[1].resolved, false);
  assert.equal(r.observations[1].text, originalText);
  assert.equal(r.observations[1].correctionRequests!.length, 1);
  assert.deepEqual(
    applyPilotCommand(r, op, actor, '2026-11-28T13:00:00Z', () => crypto.randomUUID()),
    r,
  );
  r = apply(r, {
    action: 'responder',
    observationId: second.id,
    text: 'La foto muestra el acceso completo del equipo.',
  });
  r = apply(r, { action: 'presentar' });
  assert.equal(r.observations[1].reply!.text, 'La foto muestra el acceso completo del equipo.');
  assert.ok(r.observations[1].replyHistory!.length >= 1);
  assert.equal(r.observations[0].resolved, true);
});
test('malformed, foreign and repeated return requests are rejected atomically', () => {
  const r = corrections();
  const o = r.observations[0];
  const baseline = JSON.stringify(r);
  for (const items of [
    [{ observationId: 'unknown', text: 'Revisar otra vez', requirementId: o.requirementId }],
    [{ observationId: o.id, text: 'Revisar otra vez', requirementId: 'PEMP-EQ-II-06' }],
    [
      { observationId: o.id, text: 'Revisar otra vez', requirementId: o.requirementId },
      { observationId: o.id, text: 'Revisar otra vez', requirementId: o.requirementId },
    ],
  ])
    assert.throws(() => apply(r, { action: 'observar', text: 'Revisión', observations: items }));
  assert.equal(JSON.stringify(r), baseline);
});
test('short correction requests remain invalid and absence of reply cannot be marked reviewed', () => {
  const r = corrections();
  const o = r.observations[0];
  assert.equal(
    reviewDecisionSummary(r, { [o.id]: { kind: 'return', text: 'no' } }, []).invalid.length,
    1,
  );
  delete o.reply;
  assert.equal(
    reviewDecisionSummary(r, { [o.id]: { kind: 'corrected' } }, []).unreviewed.length,
    2,
  );
});
test('manual explanation survives immutable presentation alongside automatic data/file diff', () => {
  let r = apply(equipmentFixture(), {
    action: 'observar',
    text: 'Verifica el modelo y el archivo.',
    requirementId: 'PEMP-EQ-II-01',
  });
  const oldSnapshots = JSON.stringify(r.submittedSnapshots);
  r.data.model = '600S';
  r.version++;
  const o = r.observations[0];
  r = apply(r, {
    action: 'responder',
    observationId: o.id,
    text: 'Se corrigió el modelo del equipo.',
  });
  r = apply(r, { action: 'presentar' });
  assert.equal(r.observations[0].reply!.text, 'Se corrigió el modelo del equipo.');
  assert.equal(r.observations[0].reply!.automatic, undefined);
  assert.ok(Array.isArray(r.observations[0].reply!.changes));
  assert.equal(JSON.stringify(r.submittedSnapshots!.slice(0, -1)), oldSnapshots);
});
test('all accepted corrections still require explicit authorized approval and complete evidence', () => {
  let r = corrections();
  for (const o of r.observations)
    r = apply(r, { action: 'resolver', observationId: o.id, text: '' });
  assert.equal(r.status, 'En revisión humana');
  assert.equal(r.code, undefined);
  const approved = approveEquipment(
    r,
    { id: crypto.randomUUID(), action: 'acreditar-equipo', text: '' },
    actor,
    'PEMP-2026-005',
    '2026-11-28T15:00:00Z',
  );
  assert.equal(approved.status, 'Acreditado');
  assert.equal(approved.validity!.expiresAt, '2027-11-28T15:00:00.000Z');
  r.evidence = r.evidence.filter((e) => e.requisitoId !== 'PEMP-EQ-II-01');
  assert.ok(equipmentApprovalBlockers(r).some((s) => s.includes('Evidencia pendiente')));
});

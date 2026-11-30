import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { fieldsFor } from '../src/features/accreditations/domain/fields.ts';
import {
  applyPilotCommand,
  canEditDossier,
} from '../src/features/accreditations/domain/reviewWorkflow.ts';
import type {
  PilotActor,
  PilotCommand,
} from '../src/features/accreditations/domain/reviewWorkflow.ts';
import { summary, validityIssue } from '../src/features/accreditations/domain/rules.ts';
import { validateDraft } from '../server/schema.mjs';
const actor: PilotActor = {
  subject: 'TEST-OWNER',
  name: 'DATOS DE DEMOSTRACIÓN',
  email: 'reviewer@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
};
const now = '2026-11-04T03:00:00.000Z';
function fixture() {
  const memory = createMemoryInfrastructure();
  const app = createAccreditationService(memory);
  const record = app.createDraft('pemp-operator');
  for (const f of fieldsFor(record.type))
    record.data[f.key] =
      f.options?.[0] ?? (f.type === 'date' ? '2026-01-01' : 'DATOS DE DEMOSTRACIÓN');
  record.data.identity = '12345678';
  record.data.certificateExpiry = '2099-12-31';
  for (const req of record.requirementsSnapshot) {
    record.responses[req.id] = { answer: 'Cumple', justification: '', extra: '' };
    for (const slot of req.evidence)
      record.evidence.push({
        expedienteId: record.id,
        requisitoId: req.id,
        slotId: slot.id,
        archivoId: crypto.randomUUID(),
        filename: 'test.pdf',
        mimeType: 'application/pdf',
        size: 20,
        uploadedBy: 'TEST',
        uploadedAt: now,
        storageProvider: 'google-drive',
        externalFileId: 'TEST-FILE',
        version: 1,
        archived: false,
      });
  }
  assert.equal(summary(record).errors.length, 0);
  return { memory, app, record };
}
function command(
  action: PilotCommand['action'],
  fields: Record<string, string> = {},
): PilotCommand {
  return { id: crypto.randomUUID(), action, ...fields } as PilotCommand;
}
const apply = (
  record: ReturnType<typeof fixture>['record'],
  operation: PilotCommand,
  user = actor,
) => applyPilotCommand(record, operation, user, now, () => crypto.randomUUID());

test('multiple observations are issued atomically, preserve versions and idempotence, reject invalid batch without partial changes', () => {
  let record = apply(fixture().record, command('presentar'));
  record = apply(record, command('iniciar-revision'));
  const before = structuredClone(record);
  const op: PilotCommand = {
    id: crypto.randomUUID(),
    action: 'observar',
    text: 'Observaciones de revisión',
    observations: [
      { text: 'Corrige el documento general.' },
      {
        text: 'Reemplaza la evidencia de este requisito.',
        requirementId: record.requirementsSnapshot[0].id,
      },
    ],
  };
  const next = apply(record, op);
  assert.equal(next.status, 'Observado');
  assert.equal(next.observations.length, 2);
  assert.deepEqual(record, before);
  assert.equal(next.version, record.version);
  assert.deepEqual(apply(next, op), next);
  assert.throws(
    () =>
      apply(record, {
        ...op,
        id: crypto.randomUUID(),
        observations: [op.observations![0], { text: 'x' }],
      }),
    /cada observación/,
  );
  assert.deepEqual(record, before);
  assert.throws(
    () =>
      apply(record, {
        ...op,
        id: crypto.randomUUID(),
        observations: [{ text: 'Requisito inventado', requirementId: 'UNKNOWN' }],
      }),
    /pertenece/,
  );
  assert.throws(() => apply(record, op, { ...actor, canReviewPilot: false }), /autorizada/);
  validateDraft(next);
});

test('presentation creates an immutable snapshot, locks editing and is idempotent without official approval', () => {
  const { record } = fixture();
  const op = command('presentar');
  const submitted = apply(record, op);
  assert.equal(record.status, 'Borrador');
  assert.equal(submitted.status, 'Presentado');
  assert.equal(canEditDossier(submitted), false);
  record.data.name = 'CAMBIO POSTERIOR';
  assert.notEqual(submitted.submittedSnapshots![0].data.name, record.data.name);
  assert.equal(submitted.workflow!.submittedBy.subject, actor.subject);
  assert.equal(apply(submitted, op), submitted);
  assert.deepEqual(submitted.reviews, []);
  assert.equal(submitted.validity, undefined);
  assert.ok(validityIssue(submitted));
  validateDraft(submitted);
});

test('review requires an authorized Google actor, self-review policy and the submitted content version', () => {
  const { record } = fixture();
  const submitted = apply(record, command('presentar'));
  assert.throws(
    () => apply(submitted, command('iniciar-revision'), { ...actor, canReviewPilot: false }),
    /autorizada/,
  );
  assert.throws(
    () => apply(submitted, command('iniciar-revision'), { ...actor, allowSelfReviewPilot: false }),
    /propio/,
  );
  const altered = structuredClone(submitted);
  altered.version++;
  assert.throws(() => apply(altered, command('iniciar-revision')), /versión presentada/);
  const reviewing = apply(submitted, command('iniciar-revision'));
  assert.equal(reviewing.workflow!.events.at(-1)!.selfReview, true);
  const other = apply(submitted, command('iniciar-revision'), {
    ...actor,
    subject: 'TEST-OTHER',
    allowSelfReviewPilot: false,
  });
  assert.equal(other.workflow!.events.at(-1)!.selfReview, false);
});

test('observations, replies and corrected presentation persist versions and only reviewer resolves', () => {
  const { record, memory, app } = fixture();
  let current = apply(apply(record, command('presentar')), command('iniciar-revision'));
  current = apply(
    current,
    command('observar', {
      text: 'Revisar alcance del certificado',
      requirementId: current.requirementsSnapshot[0].id,
    }),
  );
  const observationId = current.observations[0].id;
  assert.equal(current.status, 'Observado');
  assert.equal(canEditDossier(current), true);
  const automatic = apply(current, command('presentar'));
  assert.equal(automatic.observations[0].reply?.automatic, true);
  assert.equal(automatic.observations[0].reply?.text, '');
  assert.equal(automatic.observations[0].resolved, false);
  assert.throws(
    () =>
      apply(
        current,
        command('responder', { observationId, text: 'Alcance corregido en certificado' }),
        { ...actor, subject: 'OTHER' },
      ),
    /solicitante/,
  );
  memory.hydrate([current], []);
  for (let i = 0; i < 20; i++)
    app.updateData(current.id, { ...current.data, company: `TEST ${i}` });
  current = app.getRecord(current.id)!;
  assert.equal(current.submittedSnapshots!.length, 1); // no snapshot per keystroke
  current = apply(
    current,
    command('responder', { observationId, text: 'Se corrigió el alcance y sus datos' }),
  );
  assert.equal(current.observations[0].resolved, false);
  current = apply(current, command('presentar'));
  assert.equal(current.status, 'Subsanación presentada');
  assert.equal(current.submittedSnapshots!.length, 2);
  current = apply(current, command('iniciar-revision'));
  assert.throws(
    () =>
      apply(current, command('conformidad-documental', { text: 'Se revisó todo el expediente' })),
    /sin resolver/,
  );
  assert.throws(
    () =>
      apply(current, command('resolver', { observationId, text: 'Subsanación verificada' }), {
        ...actor,
        canReviewPilot: false,
      }),
    /autorizada/,
  );
  current = apply(
    current,
    command('resolver', { observationId, text: 'Se verificó el alcance subsanado' }),
  );
  current = apply(
    current,
    command('conformidad-documental', { text: 'Revisión documental completada en piloto' }),
  );
  assert.equal(current.status, 'Conforme documentalmente');
  assert.equal(current.observations[0].resolved, true);
  assert.deepEqual(current.reviews, []);
  assert.equal(current.validity, undefined);
  assert.ok(validityIssue(current));
  validateDraft(current);
});

test('incomplete presentations, invalid references and No cumple cannot reach documentary conformity', () => {
  const { record } = fixture();
  const missing = structuredClone(record);
  missing.data.name = '';
  assert.throws(() => apply(missing, command('presentar')), /Completa/);
  const reviewing = apply(apply(record, command('presentar')), command('iniciar-revision'));
  assert.throws(
    () =>
      apply(
        reviewing,
        command('observar', { text: 'Requisito no perteneciente', requirementId: 'OTHER' }),
      ),
    /requisito/,
  );
  const nonconforming = structuredClone(reviewing);
  nonconforming.responses[record.requirementsSnapshot[0].id].answer = 'No cumple';
  assert.throws(
    () =>
      apply(
        nonconforming,
        command('conformidad-documental', { text: 'Intento de conformidad indebida' }),
      ),
    /No cumple/,
  );
});

test('operator certificate remains mandatory in pilot; absent or unsaved evidence cannot be presented', () => {
  const { record } = fixture();
  record.evidence = [];
  assert.ok(summary(record).errors.some((e) => e.startsWith('Evidencia pendiente:')));
  assert.throws(() => apply(record, command('presentar')), /Completa/);
  const unsaved = fixture().record;
  delete unsaved.evidence[0].externalFileId;
  assert.throws(() => apply(unsaved, command('presentar')), /Drive/);
});

test('rejection requires an authorized reviewer and reason, closes editing and remains idempotent', () => {
  const { record } = fixture();
  const submitted = apply(record, command('presentar'));
  const reject = command('rechazar', {
    text: 'Documentación incompatible con el alcance solicitado',
  });
  assert.throws(() => apply(submitted, reject), /Inicia/);
  const reviewing = apply(submitted, command('iniciar-revision'));
  assert.throws(() => apply(reviewing, reject, { ...actor, canReviewPilot: false }), /autorizada/);
  assert.throws(() => apply(reviewing, command('rechazar', { text: ' ' })), /motivo/);
  const rejected = apply(reviewing, reject);
  assert.equal(rejected.status, 'Rechazado');
  assert.equal(canEditDossier(rejected), false);
  assert.deepEqual(apply(rejected, reject), rejected);
  assert.throws(() => apply(rejected, command('presentar')), /cerrado/);
  assert.throws(
    () => apply(rejected, command('conformidad-documental', { text: 'Intento de reapertura' })),
    /Inicia/,
  );
  assert.equal(rejected.workflow?.events.at(-1)?.command.action, 'rechazar');
  validateDraft(rejected);
});

test('documentary conformity can be reopened for accreditation review without granting official approval', () => {
  const { record } = fixture();
  let current = apply(apply(record, command('presentar')), command('iniciar-revision'));
  current = apply(
    current,
    command('conformidad-documental', { text: 'Prueba documental finalizada' }),
  );
  current = apply(current, command('iniciar-revision'));
  assert.equal(current.status, 'En revisión humana');
  current = apply(
    current,
    command('observar', { text: 'Adjuntar evidencias para la acreditación operativa' }),
  );
  assert.equal(current.status, 'Observado');
  assert.equal(canEditDossier(current), true);
  assert.equal(current.code, undefined);
});

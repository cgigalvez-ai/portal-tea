import { correctionChanges } from './correctionChanges.ts';
import type { AltinaAction } from './altina.ts';
import { PILOT_OPTIONAL_ATTACHMENTS } from './pilotPolicy.ts';
import type { Accreditation, ReviewObservation } from './models.ts';
import { pilotSummary as summary } from './rules.ts';
export interface PilotActor {
  subject: string;
  name: string;
  email: string;
  canReviewPilot: boolean;
  allowSelfReviewPilot: boolean;
  canAccreditEquipment?: boolean;
}
export type PilotCommand =
  | { id: string; action: AltinaAction; runId: string }
  | { id: string; action: 'presentar' }
  | { id: string; action: 'iniciar-revision' }
  | {
      id: string;
      action: 'observar';
      text: string;
      requirementId?: string;
      observations?: { text: string; requirementId?: string; observationId?: string }[];
    }
  | { id: string; action: 'responder'; observationId: string; text: string }
  | { id: string; action: 'resolver'; observationId: string; text: string }
  | { id: string; action: 'conformidad-documental'; text: string }
  | { id: string; action: 'rechazar'; text: string }
  | { id: string; action: 'acreditar-equipo'; text: string }
  | { id: string; action: 'acreditar-operador' };
export interface PilotReviewEvent {
  id: string;
  command: PilotCommand;
  at: string;
  actor: Pick<PilotActor, 'subject' | 'name' | 'email'>;
  contentVersion: number;
  selfReview: boolean;
}
export interface PilotWorkflow {
  mode: 'piloto';
  altinaRunId?: string;
  submittedBy: Pick<PilotActor, 'subject' | 'name' | 'email'>;
  submittedAt: string;
  submittedVersion: number;
  events: PilotReviewEvent[];
}
export function canEditDossier(record: Accreditation) {
  return record.status === 'Borrador' || record.status === 'Observado';
}
function demand(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const textValue = (text: unknown) =>
  typeof text === 'string' && text.trim().length >= 5 && text.trim().length <= 4000;
/** Trusted actor comes from server-side Google identity, never from form fields or request JSON. */
export function applyPilotCommand(
  record: Accreditation,
  command: PilotCommand,
  actor: PilotActor,
  now: string,
  eventId: () => string,
): Accreditation {
  demand(actor.subject && actor.email && actor.name, 'Debes identificarte con Google.');
  demand(
    !record.code && !record.validity && !record.reviews.length && !record.compatibilityValidated,
    'Este flujo no modifica acreditaciones oficiales.',
  );
  demand(
    [
      'Borrador',
      'Presentado',
      'En prevalidación',
      'En revisión humana',
      'Observado',
      'Subsanación presentada',
      'Conforme documentalmente',
      'Rechazado',
    ].includes(record.status),
    'Estado fuera del flujo documental del piloto.',
  );
  const previous = record.workflow?.events.find((e) => e.id === command.id);
  if (previous) {
    demand(
      JSON.stringify(previous.command) === JSON.stringify(command) &&
        previous.actor.subject === actor.subject,
      'El identificador de operación ya se utilizó.',
    );
    return record;
  }
  const next = structuredClone(record);
  const identity = { subject: actor.subject, name: actor.name, email: actor.email };
  const selfReview = record.workflow?.submittedBy.subject === actor.subject;
  const review = () => {
    demand(actor.canReviewPilot, 'Tu cuenta no está autorizada como revisor del piloto.');
    demand(!selfReview || actor.allowSelfReviewPilot, 'No puedes revisar tu propio expediente.');
    demand(
      record.workflow?.submittedVersion === record.version,
      'La versión presentada cambió. Debe enviarse nuevamente a revisión.',
    );
  };
  if (command.action === 'presentar') {
    demand(canEditDossier(record), 'El expediente ya está presentado o cerrado para edición.');
    demand(
      !summary(record).errors.length,
      'Completa los datos, respuestas y evidencias antes de presentar.',
    );
    demand(
      record.evidence.filter((e) => !e.archived).every((e) => e.externalFileId),
      'Guarda las evidencias en Drive antes de presentar.',
    );
    if (record.workflow) {
      demand(
        record.workflow?.submittedBy.subject === actor.subject,
        'Solo el solicitante que presentó el expediente puede subsanar.',
      );
      for (const observation of next.observations.filter((o) => !o.resolved)) {
        if (
          observation.reply?.version === record.version &&
          record.workflow.events
            .map(
              (e) => e.command.action === 'responder' && e.command.observationId === observation.id,
            )
            .lastIndexOf(true) >
            record.workflow.events.map((e) => e.command.action).lastIndexOf('presentar') &&
          observation.reply.text.trim()
        ) {
          observation.reply.changes = correctionChanges(record, observation);
          continue;
        }
        if (observation.reply)
          observation.replyHistory = [
            ...(observation.replyHistory ?? []),
            structuredClone(observation.reply),
          ];
        observation.reply = {
          text: '',
          automatic: true,
          changes: correctionChanges(record, observation),
          at: now,
          actor: identity,
          version: record.version,
        };
      }
    }
    next.submittedSnapshots = [
      ...(record.submittedSnapshots ?? []),
      {
        id: command.id,
        version: record.version,
        capturedAt: now,
        data: structuredClone(record.data),
        responses: structuredClone(record.responses),
        evidence: structuredClone(record.evidence),
      },
    ];
    next.status = record.observations.length ? 'Subsanación presentada' : 'Presentado';
    next.workflow = {
      mode: 'piloto',
      submittedBy: identity,
      submittedAt: now,
      submittedVersion: record.version,
      events: [...(record.workflow?.events ?? [])],
    };
  } else {
    demand(!!record.workflow, 'El expediente aún no fue presentado.');
    if (command.action === 'responder') {
      demand(
        canEditDossier(record) && record.workflow.submittedBy.subject === actor.subject,
        'Solo el solicitante puede responder en un expediente observado.',
      );
      demand(textValue(command.text), 'Escribe una respuesta de 5 a 4000 caracteres.');
      const observation = next.observations.find(
        (o) => o.id === command.observationId && !o.resolved,
      );
      demand(observation, 'Observación pendiente no disponible.');
      if (observation.reply && observation.reply.at <= record.workflow.submittedAt)
        observation.replyHistory = [
          ...(observation.replyHistory ?? []),
          structuredClone(observation.reply),
        ];
      observation.reply = {
        text: command.text.trim(),
        at: now,
        actor: identity,
        version: record.version,
      };
    } else {
      review();
      if (command.action === 'iniciar-revision') {
        demand(
          ['Presentado', 'Subsanación presentada', 'Conforme documentalmente'].includes(
            record.status,
          ),
          'No hay una presentación pendiente de revisión.',
        );
        next.status = 'En revisión humana';
      } else if (command.action === 'observar') {
        demand(
          ['En revisión humana', 'Observado'].includes(record.status),
          'Inicia la revisión antes de emitir observaciones.',
        );
        const items = command.observations ?? [
          { text: command.text, requirementId: command.requirementId },
        ];
        demand(
          Array.isArray(items) && items.length > 0 && items.length <= 30,
          'Registra entre 1 y 30 observaciones.',
        );
        const returned = new Set<string>();
        for (const item of items) {
          demand(
            item && textValue(item.text),
            'Describe cada observación con 5 a 4000 caracteres.',
          );
          demand(
            !item.requirementId ||
              record.requirementsSnapshot.some((r) => r.id === item.requirementId),
            'El requisito no pertenece al expediente.',
          );
          if ('observationId' in item && item.observationId) {
            demand(!returned.has(item.observationId), 'La observación está repetida en el envío.');
            returned.add(item.observationId);
            const existing = next.observations.find(
              (o) => o.id === item.observationId && !o.resolved,
            );
            demand(
              existing?.reply && existing.requirementId === item.requirementId,
              'La subsanación no está disponible para solicitar otra corrección.',
            );
            existing.correctionRequests = [
              ...(existing.correctionRequests ?? []),
              { text: item.text.trim(), at: now, actor: identity, version: record.version },
            ];
            continue;
          }
          const observation: ReviewObservation = {
            id: eventId(),
            text: item.text.trim(),
            resolved: false,
            ...(item.requirementId ? { requirementId: item.requirementId } : {}),
            createdAt: now,
            createdBy: identity,
            contentVersion: record.version,
          };
          next.observations.push(observation);
        }
        next.status = 'Observado';
      } else if (command.action === 'resolver') {
        demand(
          record.status === 'En revisión humana',
          'Revisa la subsanación presentada antes de resolver.',
        );
        demand(
          typeof command.text === 'string' && command.text.trim().length <= 4000,
          'La resolución debe tener como máximo 4000 caracteres.',
        );
        const observation = next.observations.find(
          (o) => o.id === command.observationId && !o.resolved,
        );
        demand(observation?.reply, 'La observación no tiene una respuesta presentada.');
        demand(
          observation.reply.version <= record.workflow.submittedVersion,
          'La respuesta no pertenece a la versión presentada.',
        );
        observation.resolved = true;
        observation.resolution = {
          text: command.text.trim(),
          at: now,
          actor: identity,
          version: record.version,
        };
      } else if (command.action === 'rechazar') {
        demand(record.status === 'En revisión humana', 'Inicia la revisión antes de rechazar.');
        demand(textValue(command.text), 'Registra el motivo del rechazo (5 a 4000 caracteres).');
        next.status = 'Rechazado';
      } else if (command.action === 'conformidad-documental') {
        demand(
          record.status === 'En revisión humana',
          'Inicia la revisión del expediente presentado.',
        );
        demand(
          textValue(command.text),
          'Registra el fundamento de la conformidad documental (5 a 4000 caracteres).',
        );
        demand(
          !summary(record).errors.length && summary(record).nonconforming === 0,
          'Existen requisitos incompletos o No cumple.',
        );
        demand(
          record.observations.every((o) => o.resolved),
          'Hay observaciones sin resolver.',
        );
        next.status = 'Conforme documentalmente';
      } else demand(false, 'Acción de revisión no permitida.');
    }
  }
  next.workflow!.events.push({
    id: command.id,
    command: structuredClone(command),
    at: now,
    actor: identity,
    contentVersion: record.version,
    selfReview: command.action !== 'presentar' && command.action !== 'responder' && !!selfReview,
  });
  next.updatedAt = now;
  next.history.push({
    id: eventId(),
    at: now,
    actor: `${actor.name} (${actor.email})`,
    action: `Piloto documental: ${command.action}`,
    version: record.version,
    detail: JSON.stringify({
      commandId: command.id,
      contentVersion: record.version,
      selfReview: !!selfReview,
      state: next.status,
      optionalAttachmentsPilot: PILOT_OPTIONAL_ATTACHMENTS,
    }),
  });
  return next;
}

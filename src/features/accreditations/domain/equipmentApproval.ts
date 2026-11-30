import type { Accreditation } from './models.ts';
import type { PilotActor, PilotCommand } from './reviewWorkflow.ts';
import { summary } from './rules.ts';
export function equipmentApprovalBlockers(record: Accreditation) {
  return [
    ...(record.type !== 'pemp-equipment'
      ? ['La emisión corresponde únicamente a equipos PEMP.']
      : []),
    ...(!['En revisión humana', 'Conforme documentalmente'].includes(record.status)
      ? ['Inicia la revisión humana antes de acreditar.']
      : []),
    ...summary(record).errors,
    ...(summary(record).nonconforming ? ['Hay respuestas No cumple.'] : []),
    ...(record.observations.some((o) => !o.resolved)
      ? ['Resuelve las observaciones pendientes.']
      : []),
    ...(record.workflow?.submittedVersion !== record.version
      ? ['Debe revisarse la versión presentada actual.']
      : []),
  ];
}
export function oneYearAfter(iso: string) {
  const date = new Date(iso);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.toISOString();
}
export function approveEquipment(
  record: Accreditation,
  command: Extract<PilotCommand, { action: 'acreditar-equipo' }>,
  actor: PilotActor,
  code: string,
  now: string,
): Accreditation {
  if (!actor.canAccreditEquipment || !actor.subject || !actor.email)
    throw new Error('Tu cuenta no está autorizada para acreditar equipos.');
  const errors = equipmentApprovalBlockers(record);
  if (errors.length) throw new Error(errors.join(' '));
  if (record.code || record.validity || record.reviews.length)
    throw new Error('El expediente ya contiene una decisión oficial.');
  if (typeof command.text !== 'string' || command.text.trim().length > 4000)
    throw new Error('El comentario debe tener como máximo 4000 caracteres.');
  const snapshot = record.submittedSnapshots?.at(-1);
  if (
    !snapshot ||
    snapshot.version !== record.version ||
    (['data', 'responses', 'evidence'] as const).some(
      (key) => JSON.stringify(snapshot[key]) !== JSON.stringify(record[key]),
    )
  )
    throw new Error('El contenido no coincide con la presentación revisada.');
  const next = structuredClone(record);
  const identity = { subject: actor.subject, name: actor.name, email: actor.email };
  next.status = 'Acreditado';
  next.code = code;
  next.updatedAt = now;
  next.validity = {
    accreditedAt: now,
    expiresAt: oneYearAfter(now),
    expiryPolicyConfirmed: true,
    approvedBy: actor.subject,
    approvedAt: now,
  };
  next.reviews.push({
    reviewerId: actor.subject,
    reviewerName: actor.name,
    reviewerRole: 'ADMINISTRADOR',
    date: now.slice(0, 10),
    time: now.slice(11, 19),
    decision: 'Aprobar',
    comments: command.text.trim(),
    expedienteVersion: record.version,
  });
  next.workflow!.events.push({
    id: command.id,
    command: structuredClone(command),
    at: now,
    actor: identity,
    contentVersion: record.version,
    selfReview: record.workflow!.submittedBy.subject === actor.subject,
  });
  next.documents.push({
    id: command.id,
    code,
    version: record.version,
    issuedAt: now,
    draft: false,
    verificationCode: command.id,
  });
  next.history.push({
    id: command.id,
    at: now,
    actor: `${actor.name} (${actor.email})`,
    action: 'Equipo acreditado',
    version: record.version,
    detail: JSON.stringify({ code, expiresAt: next.validity.expiresAt, commandId: command.id }),
  });
  return next;
}

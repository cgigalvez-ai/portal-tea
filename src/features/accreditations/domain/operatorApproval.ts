import type { Accreditation } from './models.ts';
import type { PilotActor, PilotCommand } from './reviewWorkflow.ts';
import { summary, validityIssue } from './rules.ts';
const norm = (s: string) => s.trim().normalize('NFKC').toLocaleUpperCase('es');
export function requestedEquipmentIds(data: Record<string, string>): string[] {
  try {
    const values = data.targetEquipmentIds
      ? JSON.parse(data.targetEquipmentIds)
      : [data.targetEquipmentId].filter(Boolean);
    return Array.isArray(values) &&
      values.length <= 100 &&
      values.every((v) => typeof v === 'string')
      ? [...new Set<string>(values)]
      : [];
  } catch {
    return [];
  }
}
export function trainingScopes(
  data: Record<string, string>,
): { group: string; pempType: string }[] {
  try {
    const list = data.trainingScopes
      ? JSON.parse(data.trainingScopes)
      : [{ group: data.group, pempType: data.pempType }];
    return Array.isArray(list) &&
      list.length <= 6 &&
      list.every(
        (s) =>
          ['Grupo A', 'Grupo B'].includes(s.group) &&
          ['Tipo 1', 'Tipo 2', 'Tipo 3'].includes(s.pempType),
      )
      ? list
      : [];
  } catch {
    return [];
  }
}
export function trainingEquipmentTypes(data: Record<string, string>): string[] {
  try {
    const list = data.trainingEquipmentTypes
      ? JSON.parse(data.trainingEquipmentTypes)
      : [data.scope].filter(Boolean);
    return Array.isArray(list) &&
      list.length <= 4 &&
      list.every((v) =>
        ['Brazo articulado', 'Telescópico', 'Tijera', 'Mástil vertical'].includes(v),
      )
      ? [...new Set<string>(list)]
      : [];
  } catch {
    return [];
  }
}
export function operatorEquipmentIssues(
  operator: Accreditation,
  equipment: Accreditation,
  today?: string,
) {
  const reasons: string[] = [];
  if (equipment.type !== 'pemp-equipment')
    return ['La asociación debe corresponder a un equipo PEMP.'];
  const issue = validityIssue(equipment, today);
  if (issue) reasons.push(`Equipo ${equipment.code ?? equipment.data.serial}: ${issue}`);
  if (
    !trainingScopes(operator.data).some(
      (s) => s.group === equipment.data.group && s.pempType === equipment.data.pempType,
    )
  )
    reasons.push('Grupo y tipo del equipo fuera del alcance de capacitación registrado.');
  if (
    operator.data.brand &&
    norm(
      operator.data.brand === 'Otro' ? (operator.data.brandOther ?? '') : operator.data.brand,
    ) !==
      norm(
        equipment.data.brand === 'Otro' ? (equipment.data.brandOther ?? '') : equipment.data.brand,
      )
  )
    reasons.push('La marca del equipo no coincide con el alcance registrado.');
  if (operator.data.model && norm(operator.data.model) !== norm(equipment.data.model))
    reasons.push('El modelo del equipo no coincide con el alcance registrado.');
  const supported = trainingEquipmentTypes(operator.data);
  if (!supported.length) reasons.push('Selecciona los equipos PEMP incluidos en la capacitación.');
  else if (!supported.some((s) => norm(s) === norm(equipment.data.equipmentType)))
    reasons.push('La clase de equipo no coincide con la capacitación registrada.');
  if (
    operator.operatingRestrictions?.some((s) => s.trim()) ||
    equipment.operatingRestrictions?.some((s) => s.trim())
  )
    reasons.push(
      'Las restricciones operativas requieren resolución técnica antes de acreditar esta asociación.',
    );
  return reasons;
}
export function operatorApprovalBlockers(
  record: Accreditation,
  records: Accreditation[],
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }),
) {
  const ids = requestedEquipmentIds(record.data);
  return [
    ...(record.type !== 'pemp-operator' ? ['La acción corresponde a un operador PEMP.'] : []),
    ...(record.status !== 'En revisión humana'
      ? ['Inicia la revisión humana antes de acreditar al operador.']
      : []),
    ...summary(record).errors,
    ...(record.observations.some((o) => !o.resolved)
      ? ['Resuelve las observaciones pendientes.']
      : []),
    ...(record.workflow?.submittedVersion !== record.version
      ? ['Revisa la presentación actual.']
      : []),
    ...(!ids.length ? ['Asocia al operador con al menos un equipo acreditado vigente.'] : []),
    ...(record.data.certificateExpiry && record.data.certificateExpiry < today
      ? ['El certificado de capacitación está vencido.']
      : []),
    ...ids.flatMap((id) => {
      const equipment = records.find((r) => r.id === id);
      return equipment
        ? operatorEquipmentIssues(record, equipment, today)
        : ['Un equipo asociado no está disponible.'];
    }),
  ];
}
export function approveOperator(
  record: Accreditation,
  records: Accreditation[],
  command: Extract<PilotCommand, { action: 'acreditar-operador' }>,
  actor: PilotActor,
  now: string,
) {
  const previous = record.workflow?.events.find((e) => e.id === command.id);
  if (previous) {
    if (
      JSON.stringify(previous.command) !== JSON.stringify(command) ||
      previous.actor.subject !== actor.subject
    )
      throw new Error('El identificador de operación ya se utilizó.');
    return record;
  }
  if (!actor.canReviewPilot || !actor.subject || !actor.email || !actor.name)
    throw new Error('Tu cuenta no está autorizada para acreditar operadores.');
  if (actor.subject === record.workflow?.submittedBy.subject && !actor.allowSelfReviewPilot)
    throw new Error('No puedes revisar tu propio expediente.');
  const errors = operatorApprovalBlockers(
    record,
    records,
    new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Lima' }),
  );
  if (errors.length) throw new Error(errors.join(' '));
  const snapshot = record.submittedSnapshots?.at(-1);
  if (
    !snapshot ||
    snapshot.version !== record.version ||
    (['data', 'responses', 'evidence'] as const).some(
      (key) => JSON.stringify(snapshot[key]) !== JSON.stringify(record[key]),
    )
  )
    throw new Error('El contenido no coincide con la presentación revisada.');
  if (record.validity || record.reviews.length || record.code)
    throw new Error('El operador ya tiene una decisión registrada.');
  const next = structuredClone(record),
    identity = { subject: actor.subject, name: actor.name, email: actor.email };
  next.status = 'Acreditado';
  next.updatedAt = now;
  next.validity = {
    accreditedAt: now,
    approvedAt: now,
    approvedBy: actor.subject,
    expiryPolicyConfirmed: true,
    ...(record.data.certificateExpiry
      ? { expiresAt: `${record.data.certificateExpiry}T23:59:59.999-05:00` }
      : {}),
  };
  next.operatorAuthorizations = requestedEquipmentIds(record.data).map((equipmentId) => {
    const equipment = records.find((r) => r.id === equipmentId)!;
    return {
      equipmentId,
      equipmentVersion: equipment.version,
      equipmentCode: equipment.code!,
      approvedAt: now,
      approvedBy: actor.subject,
    };
  });
  next.compatibilityValidated = true;
  next.reviews.push({
    reviewerId: actor.subject,
    reviewerName: actor.name,
    reviewerRole: 'ADMINISTRADOR',
    date: now.slice(0, 10),
    time: now.slice(11, 19),
    decision: 'Aprobar',
    comments: '',
    expedienteVersion: record.version,
  });
  next.workflow!.events.push({
    id: command.id,
    command: structuredClone(command),
    at: now,
    actor: identity,
    contentVersion: record.version,
    selfReview: actor.subject === record.workflow!.submittedBy.subject,
  });
  next.history.push({
    id: command.id,
    at: now,
    actor: actor.name,
    action: 'Operador acreditado',
    version: record.version,
    detail: JSON.stringify({ equipment: next.operatorAuthorizations }),
  });
  return next;
}

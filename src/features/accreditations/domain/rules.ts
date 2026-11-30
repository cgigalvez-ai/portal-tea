import { PILOT_OPTIONAL_ATTACHMENTS } from './pilotPolicy.ts';
import type { Accreditation, EvidenceSlot, Requirement, RequirementResponse } from './models.ts';
import { fieldsFor } from './fields.ts';
import { parseTechnicalQuantity } from './technicalQuantities.ts';
import { alternativeAnswer, annexBRecommendation } from './annexB.ts';
export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const MAX_MANUAL_FILE_SIZE = 50 * 1024 * 1024;
export const isManufacturerManual = (requirementId?: string, slotId?: string) =>
  requirementId === 'PEMP-EQ-II-02' && slotId === 'manual';
export const evidenceFileLimit = (requirementId?: string, slotId?: string) =>
  isManufacturerManual(requirementId, slotId) ? MAX_MANUAL_FILE_SIZE : MAX_FILE_SIZE;
const fileTypes: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};
export function fileError(
  file: { name: string; type: string; size: number },
  format?: 'pdf' | 'image',
  context?: { requirementId: string; slotId: string },
) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!fileTypes[file.type]?.includes(ext))
    return 'Formato no permitido. Usa PDF, JPG, JPEG o PNG.';
  if (
    (format === 'pdf' || isManufacturerManual(context?.requirementId, context?.slotId)) &&
    file.type !== 'application/pdf'
  )
    return 'Se requiere un archivo PDF.';
  if (format === 'image' && !file.type.startsWith('image/'))
    return 'Se requiere una fotografía JPG, JPEG o PNG.';
  if (file.size === 0) return 'El archivo está vacío.';
  const limit = evidenceFileLimit(context?.requirementId, context?.slotId);
  if (file.size > limit) return `El archivo supera el máximo de ${limit / 1024 / 1024} MB.`;
  return '';
}
export function evidenceSlots(
  requirement: Requirement,
  response?: RequirementResponse,
  record?: Pick<Accreditation, 'data' | 'responses'>,
): EvidenceSlot[] {
  if (requirement.id === 'PEMP-OP-01') return requirement.evidence;
  if (requirement.personalSystem) {
    if (response?.answer === alternativeAnswer)
      return requirement.evidence.filter((s) =>
        [
          'alternative-photo',
          ...Array.from(
            { length: Math.max(0, Math.min(5, response.alternativeEvidenceCount ?? 1) - 1) },
            (_, i) => `alternative-photo-${i + 2}`,
          ),
        ].includes(s.id),
      );
    if (response?.answer !== 'Cumple' || !record) return [];
    const recommendation = annexBRecommendation(
      record.data,
      record.responses['PEMP-EQ-II-06A']?.extra ?? '',
      response.systemConfiguration,
      response.exposedEdge,
    );
    return requirement.evidence.filter((s) => recommendation?.components.includes(s.id));
  }
  return response?.answer === 'Cumple'
    ? requirement.evidence
    : response?.answer === 'No aplica'
      ? (requirement.naEvidence ?? [])
      : [];
}
export function generalErrors(a: Accreditation) {
  const errors: Record<string, string> = {};
  // Historical issued certificates retain the input rules used at issuance.
  const legacyIssued = a.status === 'Acreditado' && /^TEA-EQ-\d{4}-\d{6,}$/.test(a.code ?? '');
  for (const f of fieldsFor(a.type)) {
    const v = a.data[f.key]?.trim() ?? '';
    if (f.required && !v) errors[f.key] = 'Campo obligatorio.';
    const quantityField =
      a.type === 'pemp-equipment' && (f.key === 'capacity' || f.key === 'height')
        ? f.key
        : undefined;
    if (v && quantityField && !parseTechnicalQuantity(v, quantityField, a.data[`${f.key}Unit`]))
      errors[f.key] = 'Ingresa un valor positivo y una unidad válida.';
    if (
      v &&
      f.type === 'number' &&
      !quantityField &&
      (!Number.isFinite(Number(v)) || Number(v) <= 0)
    )
      errors[f.key] = 'Ingresa un número mayor que cero.';
    if (!legacyIssued && v && f.type === 'number' && !/[a-z]/i.test(v) && !/^\d+(?:\.\d)?$/.test(v))
      errors[f.key] = 'Usa punto y como máximo un decimal.';
    if (v && f.options && !f.options.includes(v)) errors[f.key] = 'Selecciona una opción válida.';
  }
  if (
    !legacyIssued &&
    a.type === 'pemp-equipment' &&
    a.data.brand === 'Otro' &&
    !a.data.brandOther?.trim()
  )
    errors.brand = 'Especifica la marca del equipo.';
  if (a.data.identity && a.type === 'pemp-equipment' && !/^\d{8}$/.test(a.data.identity))
    errors.identity = 'El DNI debe tener 8 dígitos.';
  if (a.data.identity && a.type === 'pemp-operator' && !/^[\p{L}\d-]{5,20}$/u.test(a.data.identity))
    errors.identity = 'Revisa el documento de identidad (5 a 20 caracteres).';
  const dates = ['trainingDate', 'issuedOn', 'certificateExpiry', 'registeredOn'];
  for (const key of dates)
    if (a.data[key] && !/^\d{4}-\d{2}-\d{2}$/.test(a.data[key])) errors[key] = 'Fecha inválida.';
  if (a.data.certificateExpiry && a.data.issuedOn && a.data.certificateExpiry < a.data.issuedOn)
    errors.certificateExpiry = 'El vencimiento no puede ser anterior a la emisión.';
  return errors;
}
export function requirementErrors(a: Accreditation, r: Requirement, optionalAttachments = false) {
  if (a.type === 'pemp-operator' && r.id === 'PEMP-OP-01')
    return r.evidence
      .filter(
        (slot) =>
          !a.evidence.some((e) => !e.archived && e.requisitoId === r.id && e.slotId === slot.id),
      )
      .map((slot) => `Evidencia pendiente: ${slot.label}.`);
  const response = a.responses[r.id];
  const errors: string[] = [];
  if (!response?.answer) return ['Selecciona una respuesta.'];
  if (response.answer === alternativeAnswer && !r.personalSystem)
    errors.push('Respuesta no permitida.');
  if (r.personalSystem && response.answer !== 'No cumple') {
    if (!response.declarationAccepted) errors.push('Lee y acepta la declaración obligatoria.');
    if (response.answer === alternativeAnswer) {
      if (!response.alternativeDescription?.trim())
        errors.push('Describe el sistema/equipo propuesto.');
      if (!response.justification.trim()) errors.push('La justificación técnica es obligatoria.');
    } else {
      if (!['restraint', 'combined'].includes(response.systemConfiguration ?? ''))
        errors.push('Selecciona la configuración aplicable.');
      if (
        !annexBRecommendation(
          a.data,
          a.responses['PEMP-EQ-II-06A']?.extra ?? '',
          response.systemConfiguration,
          response.exposedEdge,
        )
      )
        errors.push('Completa Grupo, Tipo y ubicación del anclaje.');
    }
  }
  if (response.answer === 'No aplica') {
    if (!r.allowNA) errors.push('No aplica no está permitido.');
    if (!response.justification.trim()) errors.push('La justificación es obligatoria.');
    if (r.extra === 'new-equipment') {
      const manufactured = response.extra;
      const now = new Date();
      const date = new Date(`${manufactured}T00:00:00`);
      const cutoff = new Date(now);
      cutoff.setFullYear(cutoff.getFullYear() - 1);
      if (!manufactured || Number.isNaN(date.getTime()) || date > now || date <= cutoff)
        errors.push(
          'La excepción requiere equipo nuevo menor de un año; registra su fecha de fabricación.',
        );
    }
  }
  if (
    response.answer === 'Cumple' &&
    r.extra === 'anchor' &&
    !['Por debajo del anillo dorsal del arnés', 'Por encima del anillo dorsal del arnés'].includes(
      response.extra,
    )
  )
    errors.push('Selecciona la ubicación del conector de anclaje.');
  for (const slot of optionalAttachments ? [] : evidenceSlots(r, response, a))
    if (!a.evidence.some((e) => !e.archived && e.requisitoId === r.id && e.slotId === slot.id))
      errors.push(`Evidencia pendiente: ${slot.label}.`);
  return errors;
}
export function summary(a: Accreditation, optionalAttachments = false) {
  const reqs = a.requirementsSnapshot;
  return {
    total: reqs.length,
    answered: reqs.filter((r) =>
      a.type === 'pemp-operator' ? !requirementErrors(a, r).length : a.responses[r.id]?.answer,
    ).length,
    conforming: reqs.filter((r) => a.responses[r.id]?.answer === 'Cumple').length,
    nonconforming: reqs.filter((r) => a.responses[r.id]?.answer === 'No cumple').length,
    notApplicable: reqs.filter((r) => a.responses[r.id]?.answer === 'No aplica').length,
    missingEvidence: reqs.reduce(
      (n, r) =>
        n +
        evidenceSlots(r, a.responses[r.id], a).filter(
          (s) =>
            !a.evidence.some((e) => !e.archived && e.requisitoId === r.id && e.slotId === s.id),
        ).length,
      0,
    ),
    errors: [
      ...Object.values(generalErrors(a)),
      ...reqs.flatMap((r) => requirementErrors(a, r, optionalAttachments)),
    ],
  };
}
export function pilotRequirementErrors(a: Accreditation, r: Requirement) {
  return requirementErrors(a, r, PILOT_OPTIONAL_ATTACHMENTS);
}
export function pilotSummary(a: Accreditation) {
  return summary(a, PILOT_OPTIONAL_ATTACHMENTS);
}
function hasValidApproval(a: Accreditation) {
  return a.reviews.some(
    (r) =>
      r.decision === 'Aprobar' &&
      r.expedienteVersion === a.version &&
      !!r.reviewerId &&
      ['ADMINISTRADOR', 'CALIFICADO_TEA'].includes(r.reviewerRole),
  );
}
export function approvalBlockers(a: Accreditation) {
  const s = summary(a);
  return [
    ...s.errors,
    ...(s.nonconforming ? ['Existen requisitos No cumple.'] : []),
    ...(a.observations.some((o) => !o.resolved) ? ['Hay observaciones pendientes.'] : []),
    ...(a.requirementsSnapshot.some(
      (r) => (r.proposed || a.responses[r.id]?.answer === 'No aplica') && !hasValidApproval(a),
    )
      ? ['Requisitos propuestos o excepciones pendientes de validación humana.']
      : []),
    ...(!hasValidApproval(a) ? ['Revisión humana autorizada pendiente.'] : []),
  ];
}
export function validityIssue(
  a: Accreditation,
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }),
) {
  if (a.status !== 'Acreditado') return `Estado ${a.status.toLocaleLowerCase('es')}.`;
  if (!a.validity) return 'Vigencia no definida.';
  if (a.type === 'pemp-operator' && a.data.certificateExpiry && a.data.certificateExpiry < today)
    return 'Certificado de competencia vencido.';
  const localDate = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : new Date(value).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  if (localDate(a.validity.accreditedAt) > today)
    return 'La acreditación aún no entra en vigencia.';
  if (a.validity.expiresAt && localDate(a.validity.expiresAt) < today)
    return 'Acreditación vencida.';
  if (!a.validity.expiresAt && !a.validity.expiryPolicyConfirmed)
    return 'Política de vigencia pendiente de validación.';
  if (approvalBlockers(a).length)
    return 'Acreditación sin conformidad documental o revisión válida.';
  return '';
}
export function publicVerification(
  record: Accreditation,
): import('./models.ts').PublicAccreditationVerification | null {
  if (!record.code) return null;
  return {
    code: record.code,
    type: record.type,
    subject:
      record.type === 'pemp-equipment'
        ? [record.data.brand, record.data.model, record.data.serial].filter(Boolean).join(' / ')
        : record.data.name,
    status: record.status,
    accreditedAt: record.validity?.accreditedAt,
    expiresAt: record.validity?.expiresAt,
  };
}

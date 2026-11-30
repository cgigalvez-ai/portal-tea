import { requirementsFor } from '../src/features/accreditations/domain/requirements.ts';
import {
  evidenceSlots,
  fileError,
  approvalBlockers,
} from '../src/features/accreditations/domain/rules.ts';
import { PortalError } from './errors.mjs';

export const tables = {
  TEA_Config: ['clave', 'valor'],
  TEA_Altina: [
    'id',
    'expedienteId',
    'presentacionId',
    'version',
    'estado',
    'actualizado',
    'payload',
  ],
  TEA_Expedientes: ['id', 'tipo', 'estado', 'revision', 'version', 'actualizado', 'payload'],
  TEA_Respuestas: ['expedienteId', 'requisitoId', 'payload'],
  TEA_Evidencias: ['expedienteId', 'archivoId', 'payload'],
  TEA_Historial: ['expedienteId', 'eventoId', 'payload'],
  TEA_Relaciones: ['id', 'equipoId', 'operadorId', 'payload'],
  TEA_Navegacion: ['expedienteId', 'payload'],
  TEA_Revision: ['expedienteId', 'eventoId', 'payload'],
  TEA_Presentaciones: ['expedienteId', 'presentacionId', 'parte', 'payload'],
};
export const uuid = (id) =>
  typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);
const fail = (message) => {
  throw new PortalError(400, message);
};
const jsonEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function cell(value) {
  const result = typeof value === 'string' ? value : JSON.stringify(value);
  if (result.length > 45000)
    fail('Un campo supera el límite de una celda de Sheets. Reduce su contenido.');
  return result;
}
export function validateDraft(record) {
  if (!record || !uuid(record.id) || !['pemp-equipment', 'pemp-operator'].includes(record.type))
    fail('Expediente no válido.');
  if (
    ![
      'Borrador',
      'Presentado',
      'En prevalidación',
      'En revisión humana',
      'Observado',
      'Subsanación presentada',
      'Conforme documentalmente',
      'Rechazado',
      'Acreditado',
    ].includes(record.status) ||
    (record.status !== 'Acreditado' && (record.code || record.validity)) ||
    (record.compatibilityValidated &&
      !(record.type === 'pemp-operator' && record.status === 'Acreditado')) ||
    (record.operatorAuthorizations &&
      !(record.type === 'pemp-operator' && record.status === 'Acreditado')) ||
    !Array.isArray(record.reviews) ||
    (record.status !== 'Acreditado' && record.reviews.length) ||
    !Array.isArray(record.observations) ||
    (record.status === 'Borrador' && record.observations.length && !record.workflow?.altinaRunId)
  )
    fail('Solo se permiten expedientes del piloto sin aprobación oficial ni vigencia.');
  if (
    record.status === 'Acreditado' &&
    record.type === 'pemp-equipment' &&
    (!/^(?:TEA-EQ-\d{4}-\d{6,}|PEMP-\d{4}-\d{3,})$/.test(record.code ?? '') ||
      record.type !== 'pemp-equipment' ||
      approvalBlockers(record).length ||
      !record.validity?.expiresAt ||
      !record.validity?.approvedBy ||
      record.validity.accreditedAt !== record.validity.approvedAt ||
      record.reviews.length !== 1)
  )
    fail('Acreditación oficial incompleta.');
  if (record.type === 'pemp-operator' && record.status === 'Acreditado') {
    if (
      record.code ||
      !record.compatibilityValidated ||
      !record.operatorAuthorizations?.length ||
      record.operatorAuthorizations.length > 100 ||
      new Set(record.operatorAuthorizations.map((r) => r.equipmentId)).size !==
        record.operatorAuthorizations.length ||
      record.operatorAuthorizations.some(
        (r) =>
          !uuid(r.equipmentId) ||
          !Number.isSafeInteger(r.equipmentVersion) ||
          r.equipmentVersion < 1 ||
          typeof r.equipmentCode !== 'string' ||
          !r.equipmentCode ||
          r.approvedBy !== record.validity?.approvedBy ||
          r.approvedAt !== record.validity?.approvedAt,
      ) ||
      approvalBlockers(record).length ||
      !record.validity?.expiryPolicyConfirmed ||
      !record.validity.approvedBy ||
      record.validity.accreditedAt !== record.validity.approvedAt ||
      record.reviews.length !== 1 ||
      !record.workflow?.events?.some(
        (e) =>
          e.command.action === 'acreditar-operador' &&
          e.actor.subject === record.validity.approvedBy &&
          e.contentVersion === record.version,
      )
    )
      fail('Acreditación del operador incompleta.');
  }

  const corrected =
    record.type === 'pemp-equipment' &&
    record.workflow?.altinaRunId &&
    record.workflow.events?.some((e) => e.command.action === 'corregir-altina');
  if (record.status !== 'Borrador' || corrected) {
    if (
      record.workflow?.mode !== 'piloto' ||
      !record.workflow.submittedBy?.subject ||
      !Array.isArray(record.workflow.events) ||
      record.workflow.events.length > 1000 ||
      !Number.isSafeInteger(record.workflow.submittedVersion)
    )
      fail('Flujo documental no válido.');
    if (!Array.isArray(record.submittedSnapshots) || !record.submittedSnapshots.length)
      fail('Falta la presentación histórica del expediente.');
    for (const observation of record.observations) {
      if (
        !uuid(observation.id) ||
        typeof observation.text !== 'string' ||
        typeof observation.resolved !== 'boolean'
      )
        fail('Observaciones no válidas.');
    }
  } else if (record.workflow || record.submittedSnapshots?.length)
    fail('Un borrador no puede contener una revisión presentada.');
  const version = requirementsFor(record.type, record.requirementsVersion);
  if (
    record.requirementsVersion !== version.id ||
    !jsonEqual(record.requirementsSnapshot, version.requirements)
  )
    fail('El catálogo de requisitos no coincide con la versión del servidor.');
  if (
    !Number.isSafeInteger(record.version) ||
    record.version < 1 ||
    !Number.isFinite(Date.parse(record.createdAt)) ||
    !Number.isFinite(Date.parse(record.updatedAt))
  )
    fail('Versión o fechas no válidas.');
  if (
    !record.data ||
    typeof record.data !== 'object' ||
    Object.keys(record.data).length > 100 ||
    Object.values(record.data).some((v) => typeof v !== 'string' || v.length > 10000)
  )
    fail('Datos generales no válidos.');
  if (!record.responses || typeof record.responses !== 'object' || Array.isArray(record.responses))
    fail('Respuestas no válidas.');
  for (const [id, response] of Object.entries(record.responses)) {
    const requirement = version.requirements.find((r) => r.id === id);
    if (
      !requirement ||
      !response ||
      ![
        'Cumple',
        'No cumple',
        'No aplica',
        ...(requirement?.personalSystem ? ['Solución alternativa o excepción técnica'] : []),
        undefined,
      ].includes(response.answer) ||
      (response.answer === 'No aplica' && !requirement.allowNA) ||
      typeof response.justification !== 'string' ||
      typeof response.extra !== 'string' ||
      (response.expedienteId !== undefined && response.expedienteId !== record.id) ||
      (response.declarationAccepted !== undefined &&
        typeof response.declarationAccepted !== 'boolean') ||
      (response.exposedEdge !== undefined && typeof response.exposedEdge !== 'boolean') ||
      (response.systemConfiguration !== undefined &&
        !['restraint', 'combined'].includes(response.systemConfiguration)) ||
      (response.alternativeDescription !== undefined &&
        (typeof response.alternativeDescription !== 'string' ||
          response.alternativeDescription.length > 4000)) ||
      (response.alternativeEvidenceCount !== undefined &&
        (!Number.isInteger(response.alternativeEvidenceCount) ||
          response.alternativeEvidenceCount < 1 ||
          response.alternativeEvidenceCount > 5))
    )
      fail('Respuesta no válida para el requisito.');
    cell(response);
  }
  if (
    !Array.isArray(record.evidence) ||
    record.evidence.length > 300 ||
    new Set(record.evidence.map((e) => e.archivoId)).size !== record.evidence.length
  )
    fail('Evidencias no válidas o duplicadas.');
  const active = new Set();
  for (const e of record.evidence) {
    const req = version.requirements.find((r) => r.id === e.requisitoId);
    if (
      !req ||
      !uuid(e.archivoId) ||
      e.expedienteId !== record.id ||
      typeof e.archived !== 'boolean' ||
      !Number.isSafeInteger(e.version) ||
      e.version < 1
    )
      fail('Metadatos de evidencia no válidos.');
    const possible = [...req.evidence, ...(req.naEvidence ?? [])];
    const slot = possible.find((s) => s.id === e.slotId);
    if (
      typeof e.filename !== 'string' ||
      e.filename.length > 255 ||
      !Number.isSafeInteger(e.size) ||
      !slot ||
      fileError({ name: e.filename, type: e.mimeType, size: e.size }, slot.format, {
        requirementId: e.requisitoId,
        slotId: e.slotId,
      })
    )
      fail('Archivo o slot no válido.');
    if (!e.archived) {
      if (!evidenceSlots(req, record.responses[req.id], record).some((s) => s.id === e.slotId))
        fail('La evidencia no corresponde a la respuesta actual.');
      const key = `${req.id}/${e.slotId}`;
      if (active.has(key)) fail('Existe más de una evidencia activa por slot.');
      active.add(key);
    }
  }
  if (
    !Array.isArray(record.history) ||
    record.history.length > 5000 ||
    record.history.some(
      (h) => !uuid(h.id) || typeof h.action !== 'string' || !Number.isFinite(Date.parse(h.at)),
    )
  )
    fail('Historial no válido.');
  if (new Set(record.history.map((h) => h.id)).size !== record.history.length)
    fail('Historial duplicado.');
  if (
    !Array.isArray(record.documents) ||
    record.documents.some((d) =>
      d.draft
        ? !!(d.code || d.verificationCode || d.verificationUrl || d.qrPayload)
        : record.status !== 'Acreditado' ||
          d.code !== record.code ||
          !uuid(d.id) ||
          d.verificationCode !== d.id ||
          d.version !== record.version,
    )
  )
    fail('No se permiten documentos oficiales.');
  for (const h of record.history) cell(h);
  return record;
}
export function validateWizard(wizard, type) {
  const max = type === 'pemp-equipment' ? 4 : 2;
  if (
    !wizard ||
    !Number.isInteger(wizard.step) ||
    !Number.isInteger(wizard.visited) ||
    wizard.step < 0 ||
    wizard.visited < wizard.step ||
    wizard.visited > max ||
    !(wizard.expanded === null || typeof wizard.expanded === 'string') ||
    !(wizard.finalizedVersion === null || Number.isSafeInteger(wizard.finalizedVersion)) ||
    (wizard.equipmentAcknowledgement !== undefined &&
      (typeof wizard.equipmentAcknowledgement !== 'string' ||
        wizard.equipmentAcknowledgement.length > 25000))
  )
    fail('Navegación del formulario no válida.');
  return wizard;
}
export function ensureAppendOnly(previous, next) {
  if (
    previous.type !== next.type ||
    previous.createdAt !== next.createdAt ||
    next.version < previous.version ||
    !jsonEqual(next.history.slice(0, previous.history.length), previous.history)
  )
    throw new PortalError(
      409,
      'El historial o la versión remota cambió. Vuelve a cargar el expediente antes de guardar.',
    );
  for (const old of previous.evidence) {
    const current = next.evidence.find((e) => e.archivoId === old.archivoId);
    if (
      !current ||
      current.externalFileId !== old.externalFileId ||
      current.filename !== old.filename ||
      current.size !== old.size ||
      current.mimeType !== old.mimeType ||
      current.version !== old.version ||
      current.requisitoId !== old.requisitoId ||
      current.slotId !== old.slotId ||
      current.uploadedAt !== old.uploadedAt ||
      current.uploadedBy !== old.uploadedBy ||
      (old.archived && !current.archived)
    )
      fail('No se puede eliminar o reactivar evidencia histórica.');
  }
}
export function checkSignature(file, bytes) {
  const valid =
    file.type === 'application/pdf'
      ? bytes.subarray(0, 5).toString() === '%PDF-'
      : file.type === 'image/png'
        ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : file.type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!valid) fail('El contenido del archivo no coincide con su formato declarado.');
}

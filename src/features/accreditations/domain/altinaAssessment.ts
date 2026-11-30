import type {
  AltinaDocumentAssessment,
  AltinaEvaluator,
  AltinaEvidenceResult,
  AltinaOutcome,
  AltinaRequirementResult,
  AltinaSnapshot,
} from './altina.ts';
import type { Evidence } from './models.ts';
import { normalizeIdentity, isoDate } from './deterministicEvidence.ts';
import { certificateValidity, serialWithinRange } from './certificateRules.ts';
import { compareTechnicalQuantity } from './technicalQuantities.ts';

export function worstOutcome(values: AltinaOutcome[]): AltinaOutcome {
  return (
    ([
      'Subsanación requerida',
      'Información insuficiente',
      'Prevalidación con observaciones',
      'Prevalidación conforme',
    ].find((v) => values.includes(v as AltinaOutcome)) as AltinaOutcome) ??
    'Información insuficiente'
  );
}
const labels: Record<string, string> = {
  certificate: 'Certificado de operatividad',
  factory: 'Certificado de fábrica',
  manual: 'Manual del fabricante',
  'manual-photo': 'Fotografía del manual físico',
  door: 'Puerta / elemento de acceso al canastillo',
};
export function assessAltinaEvidence(
  slotId: string,
  a: AltinaDocumentAssessment | undefined,
  snapshot: AltinaSnapshot,
  today: string,
): AltinaEvidenceResult {
  const part: AltinaEvidenceResult = {
    slotId,
    label: labels[slotId] ?? 'Evidencia',
    outcome: 'Prevalidación conforme',
    findings: [],
  };
  const add = (outcome: AltinaOutcome, message: string, action?: string) => {
    part.outcome = worstOutcome([part.outcome, outcome]);
    part.findings.push(message);
    if (action) part.action = action;
  };
  if (a?.evidenceIssue) {
    add(
      a.evidenceIssue.outcome,
      a.evidenceIssue.message,
      'Adjunte una evidencia válida para este requisito.',
    );
    return part;
  }
  if (!a) {
    add(
      'Subsanación requerida',
      'Falta la evidencia solicitada.',
      'Adjunte la evidencia correspondiente.',
    );
    return part;
  }
  if (a.legible !== true) {
    add(
      'Información insuficiente',
      'La evidencia no permite identificar con claridad la información necesaria.',
      'Adjunte una evidencia más clara o continúe a revisión humana.',
    );
    return part;
  }
  if (slotId === 'manual-photo') {
    if (a.showsPhysicalManual === false)
      add(
        'Subsanación requerida',
        'La fotografía no contiene un manual físico identificable.',
        'Adjunte una fotografía donde el manual sea visible en su ubicación dentro de la PEMP.',
      );
    else if (a.showsPhysicalManual !== true || a.showsManualOnEquipment !== true)
      add(
        'Información insuficiente',
        'No se pudo identificar con claridad el manual físico dentro del equipo.',
        'Adjunte una fotografía donde el manual sea visible en su ubicación dentro de la PEMP.',
      );
    return part;
  }
  if (slotId === 'door') {
    if (a.showsPempBasket === true && a.showsAccess === true && a.showsDoor === false)
      add(
        'Subsanación requerida',
        'La zona de acceso visible no presenta un elemento de cierre.',
        'Presente evidencia del elemento de cierre y solicite revisión del equipo.',
      );
    else if (a.showsPempBasket !== true || a.showsAccess !== true || a.showsDoor !== true)
      add(
        'Información insuficiente',
        'La fotografía no permite identificar claramente la zona de acceso y su elemento de cierre.',
        'Adjunte una fotografía completa de la zona de acceso mostrando la puerta, barra o elemento equivalente.',
      );
    return part;
  }
  if (a.matchesDocumentType === false)
    add(
      'Subsanación requerida',
      'El archivo no corresponde al documento solicitado.',
      'Adjunte el documento correspondiente al equipo.',
    );
  else if (a.matchesDocumentType !== true)
    add(
      'Información insuficiente',
      'No se pudo identificar con claridad el tipo de documento.',
      'Adjunte una portada o documento identificable, o continúe a revisión humana.',
    );
  const expectedBrand =
    snapshot.data.brand === 'Otro' ? snapshot.data.brandOther : snapshot.data.brand;
  const exact = (left?: string, right?: string) =>
    !!left && !!right && normalizeIdentity(left) === normalizeIdentity(right);
  const modelValues = a.models?.length ? a.models : a.model ? [a.model] : [];
  if (slotId === 'certificate' || slotId === 'factory') {
    const serialMatch = exact(a.serial, snapshot.data.serial);
    if (!a.serial)
      add(
        'Información insuficiente',
        'No se identificó inequívocamente el número de serie.',
        'Adjunte un certificado donde pueda identificarse la serie del equipo.',
      );
    else if (!serialMatch)
      add(
        'Subsanación requerida',
        'El número de serie del certificado no coincide con el equipo registrado.',
        'Adjunte el certificado correspondiente a la serie registrada.',
      );
    for (const [label, known, matches] of [
      ['marca', !!a.brand, exact(a.brand, expectedBrand)],
      ['modelo', !!modelValues.length, modelValues.some((v) => exact(v, snapshot.data.model))],
    ] as const)
      if (known && !matches)
        add(
          'Prevalidación con observaciones',
          `La serie ${serialMatch ? 'coincide, pero' : 'requiere confirmación y'} la ${label === 'modelo' ? 'identificación del modelo' : 'marca'} presenta una contradicción.`,
          'Verifique marca y modelo del certificado antes de la revisión humana.',
        );
    if (slotId === 'certificate') {
      const validity = certificateValidity(a, today);
      if (validity.state === 'EXPIRED' || validity.state === 'INVALID')
        add('Subsanación requerida', validity.reason, 'Adjunte un certificado vigente del equipo.');
      else if (validity.state === 'UNKNOWN' && !a.simulated)
        add(
          'Información insuficiente',
          validity.reason,
          'Adjunte un certificado con fecha de inspección o emisión claramente identificada.',
        );
      for (const field of ['capacity', 'height'] as const) {
        const comparison = compareTechnicalQuantity(
          a.quantities?.[field],
          snapshot.data[field],
          field,
          snapshot.data[`${field}Unit`],
        );
        if (comparison === 'MISMATCH')
          add(
            'Prevalidación con observaciones',
            `${field === 'capacity' ? 'La capacidad nominal' : 'La altura máxima'} difiere del valor registrado después de normalizar las unidades.`,
            'Verifique el dato técnico registrado y su unidad.',
          );
        else if (comparison === 'UNKNOWN')
          add(
            'Prevalidación con observaciones',
            `No se pudo comparar ${field === 'capacity' ? 'la capacidad nominal' : 'la altura máxima'} identificada en el certificado.`,
            'Verifique el dato técnico y su unidad durante la revisión.',
          );
      }
    }
  } else if (slotId === 'manual') {
    if (!a.brand || !modelValues.length)
      add(
        'Información insuficiente',
        'Las páginas disponibles no permiten identificar fabricante y modelo del manual.',
        'Adjunte un manual con fabricante y modelo identificables, o continúe a revisión humana.',
      );
    else if (
      !exact(a.brand, expectedBrand) ||
      !modelValues.some((v) => exact(v, snapshot.data.model))
    )
      add(
        'Subsanación requerida',
        'El fabricante o los modelos del manual no corresponden al equipo registrado.',
        'Adjunte el manual que incluya el fabricante y modelo del equipo.',
      );
    const range = serialWithinRange(snapshot.data.serial ?? '', a.serialRange);
    if (range === 'MISMATCH')
      add(
        'Subsanación requerida',
        'La serie del equipo está fuera del rango declarado en el manual.',
        'Adjunte el manual aplicable al rango de serie del equipo.',
      );
    else if (range === 'UNKNOWN' || a.rangeAmbiguous)
      add(
        'Información insuficiente',
        'No se pudo determinar la correspondencia con el rango de serie declarado.',
        'Solicite revisión del alcance del manual para la serie del equipo.',
      );
  }
  if (a.interpretationAmbiguous)
    add(
      'Información insuficiente',
      'La evidencia contiene datos ambiguos que requieren aclaración.',
      'Presente información inequívoca o continúe a revisión humana.',
    );
  if (a.hasObservations)
    add(
      'Prevalidación con observaciones',
      'La evidencia requiere una aclaración adicional.',
      'Revise la integridad del documento presentado.',
    );
  return part;
}
export function evaluateAltinaFacts(
  definition: Omit<AltinaEvaluator, 'evaluate'>,
  snapshot: AltinaSnapshot,
  evidence: Evidence[],
  assessments: AltinaDocumentAssessment[],
  today: string,
): AltinaRequirementResult {
  const slots =
    snapshot.responses[definition.requirementId]?.answer === 'No aplica'
      ? (definition.naEvidenceSlots ?? [])
      : definition.evidenceSlots;
  const parts = slots.map((slot) =>
    assessAltinaEvidence(
      slot,
      assessments.find((a) => evidence.find((e) => e.slotId === slot)?.archivoId === a.evidenceId),
      snapshot,
      today,
    ),
  );
  if (
    definition.factoryException &&
    snapshot.responses[definition.requirementId]?.answer === 'No aplica'
  ) {
    const response = snapshot.responses[definition.requirementId],
      date = response.extra;
    if (
      !response.justification.trim() ||
      !date ||
      isoDate(date) !== date ||
      date > today ||
      certificateValidity({ issuedOn: date }, today).state !== 'VALID' ||
      date === today.replace(/^\d{4}/, String(Number(today.slice(0, 4)) - 1))
    )
      parts.push({
        slotId: 'factory-exception',
        label: 'Excepción de equipo nuevo',
        outcome: 'Subsanación requerida',
        findings: ['La excepción requiere justificación y fabricación menor de un año.'],
      });
  }
  const result: AltinaRequirementResult = {
    requirementId: definition.requirementId,
    logicVersion: definition.version,
    outcome: worstOutcome(parts.map((p) => p.outcome)),
    findings: parts.flatMap((p) => p.findings),
    parts,
    evidence: evidence.map((e) => ({
      evidenceId: e.archivoId,
      slotId: e.slotId,
      evidenceVersion: e.version,
      analyzed: assessments.find((a) => a.evidenceId === e.archivoId)?.analyzed ?? false,
      hash: assessments.find((a) => a.evidenceId === e.archivoId)?.hash,
    })),
  };
  const a = assessments.find(
    (a) => evidence.find((e) => e.slotId === 'certificate')?.archivoId === a.evidenceId,
  );
  if (a) {
    const v = certificateValidity(a, today),
      checks: Record<string, string | undefined> = {
        ...('limit' in v ? { validUntil: v.limit } : {}),
        ...('base' in v ? { dateBase: v.base } : {}),
      };
    for (const field of ['capacity', 'height'] as const) {
      const c = compareTechnicalQuantity(
        a.quantities?.[field],
        snapshot.data[field],
        field,
        snapshot.data[`${field}Unit`],
      );
      checks[field] = c === 'NOT_AVAILABLE' ? 'NO DISPONIBLE EN EL CERTIFICADO' : c;
    }
    result.technicalChecks = checks;
  }
  return result;
}

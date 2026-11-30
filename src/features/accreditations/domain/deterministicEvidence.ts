import type {
  AltinaDocumentAssessment,
  AltinaEvaluator,
  AltinaOutcome,
  AltinaRequirementResult,
  AltinaSnapshot,
} from './altina.ts';
import { certificateValidity } from './certificateRules.ts';

export const DETERMINISTIC_VERSION = 'evidence-checks-2';
export type DetectedValue = {
  status: 'identified' | 'not_identified' | 'ambiguous';
  value?: string;
  candidates: string[];
};
export interface EvidenceDeterministicCheck {
  evidenceId: string;
  requirementId: string;
  slotId: string;
  evidenceVersion: number;
  associationValid: boolean;
  fileExists: boolean | null;
  fileReadable: boolean | null;
  actualMime: string | null;
  mimeValid: boolean | null;
  extensionValid: boolean | null;
  sizeValid: boolean | null;
  empty: boolean | null;
  integrity: 'verified' | 'invalid' | 'unverified';
  validationScope?: 'pdf_structure_and_text' | 'image_decode';
  sha256?: string;
  duplicateEvidence: string[];
  textLayerAvailable?: boolean;
  textExtractionComplete?: boolean;
  modelsDetected?: string[];
  serialRange?: { start: string; end: string };
  rangeAmbiguous?: boolean;
  quantities?: AltinaDocumentAssessment['quantities'];
  manualResolution?: {
    version: string;
    method: 'deterministic' | 'requires_ai';
    documentType: 'manufacturer_manual' | null;
  };
  pageCount?: number;
  pdfProtected?: boolean;
  imageWidth?: number;
  imageHeight?: number;
  identity?: { brand: DetectedValue; model: DetectedValue; serial: DetectedValue };
  comparisons?: Partial<Record<'brand' | 'model' | 'serial', 'MATCH' | 'MISMATCH' | 'UNKNOWN'>>;
  datesDetected?: {
    inspectedOn?: DetectedValue;
    issuedOn: DetectedValue;
    expiresOn: DetectedValue;
    recommendedOn?: DetectedValue;
    unassigned: string[];
  };
  documentIndicators?: string[];
  documentTitles?: string[];
  equipmentDesignation?: DetectedValue;
  requiresAI: boolean;
  blockingOutcome?: Exclude<
    AltinaOutcome,
    'Prevalidación conforme' | 'Prevalidación con observaciones'
  >;
  signals: { code: string; message: string }[];
}
export const normalizeIdentity = (value: string) =>
  value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es');
const noAccents = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '');
const detected = (values: string[]): DetectedValue => {
  const unique = [...new Set(values.map((value) => normalizeIdentity(value)))];
  return {
    status: unique.length === 1 ? 'identified' : unique.length ? 'ambiguous' : 'not_identified',
    ...(unique.length === 1 ? { value: unique[0] } : {}),
    candidates: unique.slice(0, 8),
  };
};
const labels = {
  brand: 'marca|brand|fabricante|manufacturer',
  model: 'modelo|model',
  serial:
    '(?:(?:n[úu]mero|nro\\.?|n[°ºo.]?)\\s*(?:de\\s+)?)?serie(?:\\s*(?:no\\.?|n[°º.]|number))?|serial(?:\\s*(?:number|no\\.?))?|s/n',
};
const allLabels =
  Object.values(labels).join('|') +
  '|fecha\\s+(?:de\\s+)?(?:inspecci[oó]n|emisi[oó]n|expedici[oó]n)|capacidad(?:\\s+nominal)?|altura(?:\\s+m[aá]xima)?';
function fieldValues(text: string, label: string) {
  const candidates: string[] = [];
  // Only explicit, bounded labels are extraction evidence; a number appearing elsewhere is not a serial.
  const regex = new RegExp(
    `(?:^|[;\\n \\t])[ \\t]*(?:${label})[ \\t]*[:=][ \\t]*([^\\n;]{1,160})`,
    'gimu',
  );
  for (const match of text.normalize('NFKC').matchAll(regex)) {
    const value = match[1].split(new RegExp(`\\s+(?:${allLabels})\\s*[:=]`, 'iu'))[0].trim();
    if (value && value.length <= 100) candidates.push(value);
    if (candidates.length >= 32) break;
  }
  return candidates;
}
export function extractIdentity(text: string) {
  const serial = detected(fieldValues(text, labels.serial));
  if (serial.candidates.some((value) => /[:=,()[\]]|\s(?:\/|y|o|and|or)\s/iu.test(value))) {
    serial.status = 'ambiguous';
    delete serial.value;
  }
  return {
    brand: detected(fieldValues(text, labels.brand)),
    model: detected(fieldValues(text, labels.model)),
    serial,
  };
}
export function isoDate(value: string): string | undefined {
  const raw = noAccents(value.trim().toLowerCase());
  let year, month, day;
  let match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) [, year, month, day] = match.map(String);
  else {
    match = raw.match(
      /^(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})$/,
    );
    if (match) {
      day = match[1];
      year = match[3];
      month = String(
        {
          enero: 1,
          febrero: 2,
          marzo: 3,
          abril: 4,
          mayo: 5,
          junio: 6,
          julio: 7,
          agosto: 8,
          septiembre: 9,
          setiembre: 9,
          octubre: 10,
          noviembre: 11,
          diciembre: 12,
        }[match[2] as 'enero'],
      );
    } else {
      match = raw.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
      // Without an explicit convention, 03/04 is ambiguous. Never guess a locale.
      if (!match || Number(match[1]) <= 12) return;
      [, day, month, year] = match;
    }
  }
  const result = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    !Number.isFinite(Date.parse(result)) ||
    new Date(result).toISOString().slice(0, 10) !== result
  )
    return;
  return result;
}
export function extractDates(text: string) {
  const source = noAccents(text);
  const tokens =
    source.match(
      /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{4}\b|\b\d{1,2}\s+de\s+[a-z]+\s+de\s+\d{4}\b/gi,
    ) ?? [];
  const values = {
    inspectedOn: [] as string[],
    issuedOn: [] as string[],
    expiresOn: [] as string[],
    recommendedOn: [] as string[],
  };
  const roleLabels = {
    inspectedOn:
      'fecha\\s+(?:de\\s+)?inspeccion|inspeccion(?:\\s+el)?|inspection\\s+date|date\\s+of\\s+inspection',
    issuedOn:
      'fecha\\s+de\\s+(?:emision|expedicion)|emision|expedicion|emitido\\s+el|date\\s+of\\s+issue|issue\\s+date',
    expiresOn:
      'fecha\\s+de\\s+vencimiento|vencimiento|valido\\s+hasta|expiry\\s+date|expiration\\s+date',
    recommendedOn:
      'se\\s+recomienda\\s+inspeccionar\\s+nuevamente\\s+el|proxima\\s+inspeccion|next\\s+inspection',
  };
  const dateToken =
    '\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.]\\d{1,2}[/.]\\d{4}|\\d{1,2}\\s+de\\s+[a-z]+\\s+de\\s+\\d{4}';
  for (const role of ['inspectedOn', 'issuedOn', 'expiresOn', 'recommendedOn'] as const) {
    const regex = new RegExp(
      `(?:^|[;\\n \\t])(?:${roleLabels[role]})(?:[ \\t]*[:=][ \\t]*|[ \\t]+)(${dateToken})`,
      'gimu',
    );
    for (const match of source.matchAll(regex)) values[role].push(match[1].trim());
  }
  const dateValue = (raw: string[]): DetectedValue => {
    const result = detected(raw);
    if (result.status !== 'identified') return result;
    const parsed = isoDate(result.value!);
    return parsed
      ? { ...result, value: parsed }
      : { ...result, status: 'ambiguous', value: undefined };
  };
  return {
    inspectedOn: dateValue(values.inspectedOn),
    issuedOn: dateValue(values.issuedOn),
    expiresOn: dateValue(values.expiresOn),
    recommendedOn: dateValue(values.recommendedOn),
    unassigned: [...new Set(tokens.filter((t) => !Object.values(values).flat().includes(t)))].slice(
      0,
      12,
    ),
  };
}
export function compareExtracted(
  check: EvidenceDeterministicCheck,
  definition: AltinaEvaluator,
  snapshot: AltinaSnapshot,
  today: string,
) {
  const assessment: AltinaDocumentAssessment = {
    evidenceId: check.evidenceId,
    legible: null,
    matchesDocumentType: null,
    analyzed: false,
    hash: check.sha256,
    ...(check.quantities ? { quantities: check.quantities } : {}),
  };
  check.comparisons = {};
  for (const key of definition.comparisons[check.slotId] ?? []) {
    const field = check.identity?.[key];
    const expected =
      key === 'brand' && snapshot.data.brand === 'Otro'
        ? snapshot.data.brandOther
        : snapshot.data[key];
    check.comparisons[key] =
      field?.status === 'identified' && expected
        ? normalizeIdentity(field.value!) === normalizeIdentity(expected)
          ? 'MATCH'
          : 'MISMATCH'
        : 'UNKNOWN';
    if (field?.status === 'identified') assessment[key] = field.value;
    if (
      check.comparisons[key] === 'MISMATCH' &&
      (check.slotId !== 'certificate' || key === 'serial')
    ) {
      check.blockingOutcome = 'Subsanación requerida';
      check.signals.push({
        code: `${key.toUpperCase()}_MISMATCH`,
        message:
          key === 'serial'
            ? 'Número de serie del documento no coincide con el registrado en el expediente.'
            : key === 'brand'
              ? 'La marca del documento no coincide con la registrada en el expediente.'
              : 'El modelo del documento no coincide con el registrado en el expediente.',
      });
    }
  }
  if (definition.dateSlots?.includes(check.slotId)) {
    for (const key of ['inspectedOn', 'issuedOn', 'expiresOn'] as const) {
      const date = check.datesDetected?.[key];
      if (date?.status === 'identified') assessment[key] = date.value;
    }
    assessment.inspectionDateAmbiguous = check.datesDetected?.inspectedOn?.status === 'ambiguous';
    const validity = certificateValidity(assessment, today);
    if (validity.state === 'EXPIRED' || validity.state === 'INVALID') {
      check.blockingOutcome = 'Subsanación requerida';
      check.signals.push({
        code: 'DOCUMENT_DATE_INVALID',
        message: validity.reason,
      });
    }
  }
  if (check.blockingOutcome) check.requiresAI = false;
  return assessment;
}
export function deterministicRequirementResult(
  definition: AltinaEvaluator,
  checks: EvidenceDeterministicCheck[],
): AltinaRequirementResult | undefined {
  const related = checks.filter((c) => c.requirementId === definition.requirementId);
  const blocking =
    related.find((c) => c.blockingOutcome === 'Subsanación requerida') ??
    related.find((c) => c.blockingOutcome);
  if (!blocking) return;
  return {
    requirementId: definition.requirementId,
    logicVersion: definition.version,
    outcome: blocking.blockingOutcome!,
    action: 'Revise el hallazgo y adjunte una evidencia válida para este requisito.',
    findings: [...new Set(related.flatMap((c) => c.signals.map((s) => s.message)))],
    evidence: related.map((c) => ({
      evidenceId: c.evidenceId,
      slotId: c.slotId,
      evidenceVersion: c.evidenceVersion,
      analyzed: false,
      ...(c.sha256 ? { hash: c.sha256 } : {}),
    })),
    requiresAI: false,
  };
}
export function flagDuplicateEvidence(checks: EvidenceDeterministicCheck[]) {
  const hashes = new Map<string, EvidenceDeterministicCheck[]>();
  for (const check of checks)
    if (check.sha256) {
      const group = hashes.get(check.sha256) ?? [];
      group.push(check);
      hashes.set(check.sha256, group);
    }
  for (const group of hashes.values())
    if (group.length > 1)
      for (const check of group) {
        check.duplicateEvidence = group
          .filter(
            (c) =>
              c.evidenceId !== check.evidenceId &&
              (c.requirementId !== check.requirementId || c.slotId !== check.slotId),
          )
          .map((c) => c.evidenceId);
        if (check.duplicateEvidence.length)
          check.signals.push({
            code: 'DUPLICATE_EVIDENCE',
            message: 'Evidencia duplicada detectada.',
          });
      }
}

export function extractDocumentIndicators(text: string) {
  const lines = text.split('\n').map((line) => line.trim());
  return {
    words: ['certificado', 'operatividad', 'inspección', 'manual', 'operación'].filter((word) =>
      text.toLocaleLowerCase('es').includes(word),
    ),
    titles: [
      ...new Set(
        lines.filter(
          (line) => /^(?:manual\b|certificado\b|t[íi]tulo\s*:)/iu.test(line) && line.length <= 120,
        ),
      ),
    ].slice(0, 5),
    equipmentDesignation: detected(
      fieldValues(text, 'denominaci[oó]n(?:\\s+del\\s+equipo)?|equipo|equipment'),
    ),
  };
}

/** Optional on historical runs; validate the new trace without requiring a migration. */
export function validDeterministicChecks(value: unknown): value is EvidenceDeterministicCheck[] {
  if (!Array.isArray(value) || value.length > 300) return false;
  return value.every((check) => {
    if (
      !check ||
      typeof check !== 'object' ||
      typeof check.evidenceId !== 'string' ||
      typeof check.requirementId !== 'string' ||
      typeof check.slotId !== 'string' ||
      !Number.isSafeInteger(check.evidenceVersion) ||
      check.evidenceVersion < 1 ||
      typeof check.associationValid !== 'boolean' ||
      typeof check.requiresAI !== 'boolean'
    )
      return false;
    if (
      !['verified', 'invalid', 'unverified'].includes(check.integrity) ||
      !Array.isArray(check.duplicateEvidence) ||
      !check.duplicateEvidence.every((id: unknown) => typeof id === 'string') ||
      !Array.isArray(check.signals) ||
      !check.signals.every(
        (s: { code?: unknown; message?: unknown }) =>
          s && typeof s.code === 'string' && typeof s.message === 'string',
      )
    )
      return false;
    if (
      ['fileExists', 'fileReadable', 'mimeValid', 'extensionValid', 'sizeValid', 'empty'].some(
        (k) => check[k] !== null && typeof check[k] !== 'boolean',
      )
    )
      return false;
    if (check.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(check.sha256)) return false;
    if (
      check.textExtractionComplete !== undefined &&
      typeof check.textExtractionComplete !== 'boolean'
    )
      return false;
    if (
      check.manualResolution !== undefined &&
      (check.requirementId !== 'PEMP-EQ-II-02' ||
        check.slotId !== 'manual' ||
        typeof check.manualResolution?.version !== 'string' ||
        !['deterministic', 'requires_ai'].includes(check.manualResolution?.method) ||
        ![null, 'manufacturer_manual'].includes(check.manualResolution?.documentType))
    )
      return false;
    if (
      ['pageCount', 'imageWidth', 'imageHeight'].some(
        (k) => check[k] !== undefined && (!Number.isSafeInteger(check[k]) || check[k] < 1),
      )
    )
      return false;
    if (['text', 'bytes', 'base64', 'data'].some((k) => Object.hasOwn(check, k))) return false;
    return (
      check.blockingOutcome === undefined ||
      ['Información insuficiente', 'Subsanación requerida'].includes(check.blockingOutcome)
    );
  });
}

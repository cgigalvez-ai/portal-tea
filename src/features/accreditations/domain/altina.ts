import type { EvidenceDeterministicCheck } from './deterministicEvidence.ts';
import type { Accreditation, Evidence, RequirementResponse } from './models.ts';

export const ALTINA_LOGIC_VERSION = 'altina-pilot-3';
export const altinaResults = [
  'Prevalidación conforme',
  'Prevalidación con observaciones',
  'Subsanación requerida',
  'Información insuficiente',
] as const;
export type AltinaOutcome = (typeof altinaResults)[number];
export type AltinaExecutionState =
  'Pendiente' | 'Procesando' | 'Completada' | 'Fallida' | 'No ejecutada por configuración';
export type AltinaAction = 'corregir-altina' | 'continuar-revision-humana' | 'reintentar-altina';
export interface AltinaEvidenceReference {
  evidenceId: string;
  slotId: string;
  evidenceVersion: number;
  analyzed: boolean;
  hash?: string;
}
export interface AltinaRequirementResult {
  requiresAI?: boolean;
  requirementId: string;
  outcome: AltinaOutcome;
  findings: string[];
  evidence: AltinaEvidenceReference[];
  logicVersion: string;
  parts?: AltinaEvidenceResult[];
  action?: string;
  technicalChecks?: Record<string, string | undefined>;
  humanDecisionRequired?: boolean;
}
export interface AltinaEvidenceResult {
  slotId: string;
  label: string;
  outcome: AltinaOutcome;
  findings: string[];
  action?: string;
}
export interface AltinaPreparation {
  evidenceId: string;
  requirementId: string;
  slotId: string;
  sourceHash: string;
  pages: number[];
  state: 'completed' | 'failed';
  method?: 'pdf-lib' | 'unpdf-render';
  condition?: string;
  errorCode?: string;
  startedAt: string;
  finishedAt: string;
}
export interface AltinaPrevalidationResult {
  id: string;
  expedienteId: string;
  presentationId: string;
  expedienteVersion: number;
  requirementsVersion: string;
  state: AltinaExecutionState;
  requestedAt: string;
  startedAt?: string;
  finishedAt?: string;
  updatedAt: string;
  provider: { id: string; simulated: boolean };
  logicVersion: string;
  outcome: AltinaOutcome | null;
  results: AltinaRequirementResult[];
  error?: { code: string; message: string };
  activeRequirement?: string;
  consumption: null | {
    inputTokens?: number;
    outputTokens?: number;
    cost?: number;
    currency?: string;
  };
  deterministicVersion?: string;
  deterministicChecks?: EvidenceDeterministicCheck[];
  interpretations?: AltinaInterpretation[];
  preparations?: AltinaPreparation[];
  reusedInterpretations?: {
    sourceRunId: string;
    evidenceId: string;
    requirementId: string;
    slotId: string;
    hash: string;
    responseId: string;
  }[];
  previousRunId?: string;
  commandId: string;
  comparisonContext?: {
    equipment: {
      id: string;
      version: number;
      group?: string;
      pempType?: string;
      equipmentType?: string;
    }[];
    missingTarget: boolean;
  };
}
/** Auditable extraction, stored once in the existing TEA_Altina payload. Never file contents. */
export interface AltinaInterpretation {
  evidenceId: string;
  evidenceVersion: number;
  slotId: string;
  hash: string;
  requirementId: string;
  evaluatorVersion: string;
  promptVersion: string;
  provider: 'openai';
  model: string;
  configuredModel?: string;
  responseId: string | null;
  requestedAt: string;
  finishedAt: string;
  status: 'completed' | 'failed';
  errorCode?: string;
  scope?: {
    pages: number[];
    sourcePageCount: number;
    transmittedSize: number;
    transmittedSha256: string;
  };
  usage: null | {
    inputTokens: number | null;
    outputTokens: number | null;
    cachedInputTokens: number | null;
    cacheWrite30mTokens: number | null;
    cacheWrite12hTokens: number | null;
    estimatedCost: number | null;
    currency: 'USD';
    priceVersion: string | null;
  };
  extraction: null | {
    fields: Record<
      string,
      {
        value: string | string[] | boolean | null;
        status: 'identified' | 'not_identified' | 'ambiguous';
        confidence: 'high' | 'medium' | 'low' | null;
        page: number | null;
      }
    >;
    issues: ('conflicting_identification' | 'conflicting_dates' | 'incomplete_document')[];
    explanation: string;
  };
}
export interface AltinaSnapshot {
  requirementsVersion?: string;
  type?: 'pemp-equipment' | 'pemp-operator';
  priorFacts?: Record<string, Record<string, string | string[] | boolean | null>>;
  intendedEquipment?: Record<string, string>[];
  targetEquipmentMissing?: boolean;
  id?: string;
  version: number;
  data: Record<string, string>;
  responses: Record<string, RequirementResponse>;
  evidence: Evidence[];
}
export interface AltinaDocumentAssessment {
  evidenceId: string;
  legible: boolean | null;
  matchesDocumentType: boolean | null;
  brand?: string;
  model?: string;
  models?: string[];
  serial?: string;
  inspectedOn?: string;
  inspectionDateAmbiguous?: boolean;
  issuedOn?: string;
  expiresOn?: string;
  showsPhysicalManual?: boolean | null;
  showsManualOnEquipment?: boolean | null;
  showsPempBasket?: boolean | null;
  showsAccess?: boolean | null;
  showsDoor?: boolean | null;
  advisory?: string;
  hasObservations?: boolean;
  quantities?: {
    capacity?: { value: string; unit: string };
    height?: { value: string; unit: string };
  };
  serialRange?: { start: string; end: string };
  rangeAmbiguous?: boolean;
  evidenceIssue?: { outcome: AltinaOutcome; message: string };
  interpretationAmbiguous?: boolean;
  analyzed: boolean;
  simulated?: boolean;
  hash?: string;
  facts?: Record<string, string | string[] | boolean | null>;
}
export interface AltinaProvider {
  readonly id: string;
  readonly simulated: boolean;
  inspect(
    input: {
      evaluator: AltinaEvaluator;
      snapshot: AltinaSnapshot;
      evidence: Evidence[];
      readEvidence: (id: string) => Promise<Uint8Array>;
      onInterpretation?: (interpretation: AltinaInterpretation) => Promise<void>;
      onPreparation?: (preparation: AltinaPreparation) => Promise<void>;
    },
    signal: AbortSignal,
  ): Promise<AltinaDocumentAssessment[]>;
}
export interface AltinaEvaluator {
  dateSlots?: string[];
  evidenceFormats?: Record<string, 'pdf' | 'image'>;
  requirementId: string;
  introducedIn?: string;
  version: string;
  requiredData: string[];
  evidenceSlots: string[];
  naEvidenceSlots?: string[];
  comparisons: Record<string, readonly ('brand' | 'model' | 'serial')[]>;
  photoChecks?: Record<
    string,
    readonly (
      | 'showsPhysicalManual'
      | 'showsManualOnEquipment'
      | 'showsPempBasket'
      | 'showsAccess'
      | 'showsDoor'
    )[]
  >;
  factoryException?: boolean;
  deterministicChecks: readonly string[];
  documentAnalysis: boolean;
  visualAnalysis: boolean;
  humanChecks: readonly string[];
  evaluate: (
    snapshot: AltinaSnapshot,
    evidence: Evidence[],
    assessments: AltinaDocumentAssessment[],
    today: string,
  ) => AltinaRequirementResult;
}
export function currentAltinaRun(
  record: Accreditation,
  runs: readonly AltinaPrevalidationResult[],
) {
  return runs.find((r) => r.id === record.workflow?.altinaRunId);
}
export function altinaAllowsHumanReview(record: Accreditation, run?: AltinaPrevalidationResult) {
  if (!record.workflow?.altinaRunId) return true; // Existing presentations predate Altina.
  if (
    !run ||
    run.id !== record.workflow.altinaRunId ||
    run.expedienteVersion !== record.version ||
    run.presentationId !== record.submittedSnapshots?.at(-1)?.id
  )
    return false;
  return (
    run.state === 'No ejecutada por configuración' ||
    (run.state === 'Completada' && run.outcome === 'Prevalidación conforme') ||
    !!record.workflow.events.find(
      (e) =>
        e.command.action === 'continuar-revision-humana' &&
        e.command.runId === run.id &&
        e.contentVersion === record.version,
    )
  );
}

/** Only the original registrant may choose how to continue a current prevalidation. */
export function applyAltinaAction(
  record: Accreditation,
  run: AltinaPrevalidationResult | undefined,
  command: { id: string; action: AltinaAction; runId: string },
  actor: import('./reviewWorkflow.ts').PilotActor,
  now: string,
  eventId: () => string,
): Accreditation {
  const previous = record.workflow?.events.find((e) => e.id === command.id);
  if (previous) {
    if (
      JSON.stringify(previous.command) !== JSON.stringify(command) ||
      previous.actor.subject !== actor.subject
    )
      throw new Error('El identificador de operación ya se utilizó.');
    return record;
  }
  if (
    !['pemp-equipment', 'pemp-operator'].includes(record.type) ||
    record.code ||
    !record.workflow ||
    record.workflow.submittedBy.subject !== actor.subject ||
    !actor.subject ||
    !actor.email
  )
    throw new Error('Solo el registrante identificado puede continuar su prevalidación.');
  if (
    !run ||
    run.id !== command.runId ||
    record.workflow.altinaRunId !== run.id ||
    run.expedienteVersion !== record.version ||
    run.presentationId !== record.submittedSnapshots?.at(-1)?.id ||
    record.status !== 'En prevalidación'
  )
    throw new Error('La ejecución ya no corresponde a una presentación pendiente.');
  const findings = run.state === 'Completada' && run.outcome !== 'Prevalidación conforme';
  if (
    (command.action === 'corregir-altina' && !findings) ||
    (command.action === 'reintentar-altina' && run.state !== 'Fallida') ||
    (command.action === 'continuar-revision-humana' && !findings && run.state !== 'Fallida')
  )
    throw new Error('Esta acción no corresponde al resultado de Altina.');
  const next = structuredClone(record);
  next.status =
    command.action === 'corregir-altina'
      ? 'Borrador'
      : command.action === 'continuar-revision-humana'
        ? record.observations.length
          ? 'Subsanación presentada'
          : 'Presentado'
        : 'En prevalidación';
  const identity = { subject: actor.subject, name: actor.name, email: actor.email };
  next.workflow!.events.push({
    id: command.id,
    command,
    actor: identity,
    at: now,
    contentVersion: record.version,
    selfReview: false,
  });
  next.updatedAt = now;
  next.history.push({
    id: eventId(),
    at: now,
    actor: `${actor.name} (${actor.email})`,
    action: `Altina: ${command.action}`,
    version: record.version,
    detail: JSON.stringify({ runId: run.id, outcome: run.outcome, version: record.version }),
  });
  return next;
}

import type { AltinaEvaluator, AltinaRequirementResult, AltinaSnapshot } from './altina.ts';
import type { Evidence } from './models.ts';
import { evaluateAltinaFacts } from './altinaAssessment.ts';
import { evaluateExtended } from './extendedAltina.ts';
import { equipmentRequirements } from './requirements.ts';
import { evidenceSlots } from './rules.ts';
import { alternativeAnswer } from './annexB.ts';
const outcome = (
  requirementId: string,
  logicVersion: string,
  evidence: Evidence[],
  findings: string[],
  mismatch: boolean,
): AltinaRequirementResult => ({
  requirementId,
  logicVersion,
  evidence: evidence.map((e) => ({
    evidenceId: e.archivoId,
    slotId: e.slotId,
    evidenceVersion: e.version,
    analyzed: false,
  })),
  findings,
  action: 'Revise el hallazgo y corrija la información o evidencia correspondiente.',
  outcome: mismatch ? 'Subsanación requerida' : 'Información insuficiente',
});
function evaluator(config: Omit<AltinaEvaluator, 'evaluate'>): AltinaEvaluator {
  return {
    ...config,
    evaluate: (snapshot, evidence, assessments, today) =>
      evaluateAltinaFacts(config, snapshot, evidence, assessments, today),
  };
}
const baseEvaluators: readonly AltinaEvaluator[] = [
  evaluator({
    requirementId: 'PEMP-EQ-II-01',
    comparisons: {
      certificate: ['brand', 'model', 'serial'],
      factory: ['brand', 'model', 'serial'],
    },
    factoryException: true,
    dateSlots: ['certificate'],
    version: '2',
    requiredData: ['brand', 'model', 'serial'],
    evidenceSlots: ['certificate'],
    naEvidenceSlots: ['factory'],
    deterministicChecks: [
      'existencia',
      'identidad exacta',
      'fechas disponibles',
      'excepción equipo nuevo',
    ],
    documentAnalysis: true,
    visualAnalysis: false,
    humanChecks: [
      'Validez técnica y autenticidad del certificado',
      'Criterio del fabricante sobre vigencia',
    ],
  }),
  evaluator({
    requirementId: 'PEMP-EQ-II-02',
    evidenceFormats: { manual: 'pdf', 'manual-photo': 'image' },
    comparisons: { manual: ['brand', 'model'] },
    photoChecks: { 'manual-photo': ['showsPhysicalManual', 'showsManualOnEquipment'] },
    version: '2',
    requiredData: ['brand', 'model'],
    evidenceSlots: ['manual', 'manual-photo'],
    deterministicChecks: ['existencia por slot', 'marca y modelo exactos'],
    documentAnalysis: true,
    visualAnalysis: true,
    humanChecks: ['Disponibilidad real del manual y alcance de sus instrucciones'],
  }),
  evaluator({
    requirementId: 'PEMP-EQ-II-06',
    evidenceFormats: { door: 'image' },
    comparisons: {},
    photoChecks: { door: ['showsPempBasket', 'showsAccess', 'showsDoor'] },
    version: '2',
    requiredData: [],
    evidenceSlots: ['door'],
    deterministicChecks: ['existencia', 'formato fotografía'],
    documentAnalysis: false,
    visualAnalysis: true,
    humanChecks: ['Comprobar físicamente el funcionamiento del cierre automático'],
  }),
];
const additionalDefinitions = [
  ['PEMP-EQ-II-03', ['program']],
  ['PEMP-EQ-II-04', ['records']],
  ['PEMP-EQ-II-05', ['modification']],
  ['PEMP-EQ-II-06A', ['anchor-photo']],
  ['PEMP-EQ-III-09', ['rescue']],
  ['PEMP-EQ-III-15', ['plan-photo']],
  [
    'PEMP-EQ-IV-15',
    [
      'harness',
      'restraint',
      'srl-class-1',
      'srl-class-2',
      'alternative-photo',
      'alternative-photo-2',
      'alternative-photo-3',
      'alternative-photo-4',
      'alternative-photo-5',
    ],
  ],
  ['PEMP-EQ-DIF-01', ['dissemination']],
  ['PEMP-OP-01', ['competence']],
] as const;
export const altinaEvaluators: readonly AltinaEvaluator[] = [
  ...baseEvaluators,
  ...additionalDefinitions.map(([requirementId, slots]): AltinaEvaluator => ({
    requirementId,
    introducedIn: requirementId.startsWith('PEMP-OP') ? 'PEMP-OPERADOR-v2' : 'PEMP-EQUIPO-v2',
    version: '1',
    requiredData: [],
    evidenceSlots: [...slots],
    ...(requirementId === 'PEMP-EQ-II-05' ? { naEvidenceSlots: [] } : {}),
    comparisons: {},
    evidenceFormats: Object.fromEntries(
      slots
        .filter(
          (s) =>
            [
              'anchor-photo',
              'plan-photo',
              'harness',
              'restraint',
              'srl-class-1',
              'srl-class-2',
              'alternative-photo',
            ].includes(s) || s.startsWith('alternative-photo'),
        )
        .map((s) => [s, 'image' as const]),
    ),
    deterministicChecks: ['existencia', 'formato', 'integridad', 'duplicidad'],
    documentAnalysis: !slots.some((s) => s.includes('photo') || s === 'harness'),
    visualAnalysis: slots.some((s) => s.includes('photo') || s === 'harness'),
    humanChecks: [],
    evaluate(snapshot, evidence, assessments, today) {
      return evaluateExtended(this, snapshot, evidence, assessments, today);
    },
  })),
];
export function activeAltinaEvaluators(context: { requirementsVersion?: string; type?: string }) {
  const type =
    context.type ??
    (context.requirementsVersion?.startsWith('PEMP-OPERADOR') ? 'pemp-operator' : 'pemp-equipment');
  return altinaEvaluators.filter(
    (e) =>
      (e.requirementId.startsWith('PEMP-OP')
        ? type === 'pemp-operator'
        : type === 'pemp-equipment') &&
      (!e.introducedIn || e.introducedIn === context.requirementsVersion),
  );
}
export function evaluatorSlots(definition: AltinaEvaluator, snapshot: AltinaSnapshot): string[] {
  if (definition.requirementId === 'PEMP-EQ-IV-15') {
    const r = equipmentRequirements.requirements.find((r) => r.id === definition.requirementId)!;
    return evidenceSlots(r, snapshot.responses[r.id], snapshot).map((s) => s.id);
  }
  return snapshot.responses[definition.requirementId]?.answer === 'No aplica'
    ? (definition.naEvidenceSlots ?? [])
    : definition.evidenceSlots;
}
export function evaluatorEvidence(definition: AltinaEvaluator, snapshot: AltinaSnapshot) {
  const slots = evaluatorSlots(definition, snapshot);
  return snapshot.evidence.filter(
    (e) => !e.archived && e.requisitoId === definition.requirementId && slots.includes(e.slotId),
  );
}
export function deterministicAltinaResult(
  definition: AltinaEvaluator,
  snapshot: AltinaSnapshot,
): AltinaRequirementResult | undefined {
  const response = snapshot.responses[definition.requirementId];
  const evidence = evaluatorEvidence(definition, snapshot);
  if (response?.answer === 'No aplica' && !response.justification.trim())
    return outcome(
      definition.requirementId,
      definition.version,
      evidence,
      ['La justificación de No aplica es obligatoria.'],
      true,
    );
  if (
    definition.requirementId === 'PEMP-EQ-II-05' &&
    response?.answer === 'No aplica' &&
    response.justification.trim()
  )
    return {
      ...outcome(definition.requirementId, definition.version, [], [], false),
      outcome: 'Prevalidación conforme',
      action: undefined,
    };
  if (
    definition.requirementId === 'PEMP-EQ-IV-15' &&
    ['Cumple', alternativeAnswer].includes(response?.answer ?? '') &&
    !response?.declarationAccepted
  )
    return outcome(
      definition.requirementId,
      definition.version,
      evidence,
      ['La declaración obligatoria no está aceptada.'],
      true,
    );
  if (response?.answer === 'No cumple')
    return outcome(
      definition.requirementId,
      definition.version,
      evidence,
      ['El registrante declaró No cumple.'],
      true,
    );
  const slots = evaluatorSlots(definition, snapshot);
  const missing =
    definition.requiredData.some(
      (k) =>
        !(
          k === 'brand' && snapshot.data.brand === 'Otro'
            ? snapshot.data.brandOther
            : snapshot.data[k]
        )?.trim(),
    ) ||
    !response?.answer ||
    (response.answer === 'No aplica' && !definition.naEvidenceSlots) ||
    (definition.requirementId === 'PEMP-EQ-IV-15' &&
      response.answer === 'Cumple' &&
      !slots.length) ||
    !slots ||
    slots.some((id) => !evidence.some((e) => e.slotId === id));
  if (missing)
    return outcome(
      definition.requirementId,
      definition.version,
      evidence,
      ['Información o evidencia requerida ausente.'],
      true,
    );
  if (
    evidence.some((e) => !!definition.photoChecks?.[e.slotId] && !e.mimeType.startsWith('image/'))
  )
    return outcome(
      definition.requirementId,
      definition.version,
      evidence,
      ['Se requiere una fotografía en el slot correspondiente.'],
      true,
    );
  return undefined;
}
export function aggregateAltina(results: AltinaRequirementResult[]) {
  return [
    'Subsanación requerida',
    'Información insuficiente',
    'Prevalidación con observaciones',
    'Prevalidación conforme',
  ].find((outcome) =>
    results.some((r) => r.outcome === outcome),
  ) as AltinaRequirementResult['outcome'];
}

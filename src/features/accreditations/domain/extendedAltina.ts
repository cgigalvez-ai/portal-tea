import type {
  AltinaDocumentAssessment,
  AltinaEvaluator,
  AltinaEvidenceResult,
  AltinaOutcome,
  AltinaSnapshot,
} from './altina.ts';
import { normalizeIdentity, isoDate } from './deterministicEvidence.ts';
import { alternativeAnswer } from './annexB.ts';
import { uppercaseWithoutAccents } from './inputFormat.ts';
type Facts = NonNullable<AltinaDocumentAssessment['facts']>;
const labels: Record<string, string> = {
  program: 'Programa de mantenimiento e inspecciones',
  records: 'Registros de mantenimiento e inspecciones',
  modification: 'Modificaciones del equipo',
  'anchor-photo': 'Punto/conector de anclaje',
  rescue: 'Plan y/o procedimiento de rescate',
  'plan-photo': 'Plan físico disponible en el equipo',
  harness: 'Arnés',
  restraint: 'Eslinga de restricción',
  'srl-class-1': 'SRL-P Clase 1',
  'srl-class-2': 'SRL-P Clase 2',
  'alternative-photo': 'Solución alternativa',
  dissemination: 'Registro de Difusión',
  competence: 'Certificado y/o constancia de competencia del operador PEMP',
};
const severity: AltinaOutcome[] = [
  'Subsanación requerida',
  'Información insuficiente',
  'Prevalidación con observaciones',
  'Prevalidación conforme',
];
export const extendedSlots = Object.keys(labels);
export function assessExtended(
  slot: string,
  a: AltinaDocumentAssessment | undefined,
  snapshot: AltinaSnapshot,
  today: string,
): AltinaEvidenceResult {
  const p: AltinaEvidenceResult = {
    slotId: slot,
    label: labels[slot] ?? 'Componente',
    outcome: 'Prevalidación conforme',
    findings: [],
  };
  const add = (
    outcome: AltinaOutcome,
    message: string,
    action = 'Corrija o complete la evidencia indicada antes de una nueva evaluación.',
  ) => {
    if (severity.indexOf(outcome) < severity.indexOf(p.outcome)) p.outcome = outcome;
    p.findings.push(message);
    p.action = action;
  };
  if (!a) {
    add('Subsanación requerida', 'Falta la evidencia solicitada.');
    return p;
  }
  if (a.evidenceIssue) {
    add(a.evidenceIssue.outcome, a.evidenceIssue.message);
    return p;
  }
  if (a.legible !== true) {
    add(
      'Información insuficiente',
      'La evidencia no permite identificar con claridad la información necesaria.',
    );
    return p;
  }
  if (a.simulated && !a.facts) {
    if (a.hasObservations)
      add('Prevalidación con observaciones', 'Hallazgo de prueba: revise la evidencia presentada.');
    return p;
  }
  const f = a.facts ?? {};
  const must = (key: string, missing: string, wrong: string) => {
    if (f[key] === false) add('Subsanación requerida', wrong);
    else if (f[key] !== true) add('Información insuficiente', missing);
  };
  if (slot === 'program') {
    must(
      'isMaintenanceProgram',
      'No se puede identificar un programa/plan de mantenimiento.',
      'El documento no corresponde a un programa/plan de mantenimiento.',
    );
    must(
      'hasMaintenanceActivities',
      'No se identifican claramente las actividades de mantenimiento.',
      'El programa no contempla actividades de mantenimiento.',
    );
    must(
      'hasSchedule',
      'No se identifica una programación, frecuencia o periodicidad.',
      'El programa no contiene programación ni periodicidad.',
    );
    must(
      'appliesToPempFamilyOrFleet',
      'No se puede relacionar el programa con una PEMP, familia o flota.',
      'El programa corresponde claramente a otro ámbito.',
    );
  } else if (slot === 'records') {
    must(
      'isMaintenanceRecord',
      'No se puede identificar un registro de mantenimiento y/o inspecciones.',
      'El archivo no es un registro de mantenimiento/inspecciones; un programa no lo sustituye.',
    );
    const date = typeof f.latestDate === 'string' ? isoDate(f.latestDate) : undefined,
      earliest = typeof f.earliestDate === 'string' ? isoDate(f.earliestDate) : undefined;
    if (!date)
      add(
        'Información insuficiente',
        'No se identificó inequívocamente la fecha más reciente del registro.',
      );
    else if (date > today || (earliest && earliest > date))
      add(
        'Subsanación requerida',
        'Las fechas del registro son futuras o cronológicamente incoherentes.',
      );
    for (const key of ['brand', 'serial', 'model'] as const) {
      const actual = key === 'model' ? a.models : a[key],
        expected =
          key === 'brand' && snapshot.data.brand === 'Otro'
            ? snapshot.data.brandOther
            : snapshot.data[key];
      if (
        actual &&
        expected &&
        !(Array.isArray(actual) ? actual : [actual]).some(
          (v) => normalizeIdentity(v) === normalizeIdentity(expected),
        )
      )
        add(
          'Subsanación requerida',
          `La identificación de ${key === 'serial' ? 'serie' : key === 'brand' ? 'marca' : 'modelo'} del registro contradice el equipo registrado.`,
        );
    }
    const program = snapshot.priorFacts?.program;
    if (
      date &&
      program?.isMaintenanceProgram === true &&
      program.hasMaintenanceActivities === true &&
      program.hasSchedule === true &&
      program.appliesToPempFamilyOrFleet === true
    ) {
      const intervalDays = positiveInteger(program.intervalDays),
        intervalMonths = positiveInteger(program.intervalMonths);
      if (!!intervalDays !== !!intervalMonths) {
        const due = new Date(date + 'T12:00:00Z');
        if (intervalMonths) {
          const day = due.getUTCDate();
          due.setUTCDate(1);
          due.setUTCMonth(due.getUTCMonth() + intervalMonths);
          const end = new Date(
            Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0),
          ).getUTCDate();
          due.setUTCDate(Math.min(day, end));
        } else due.setUTCDate(due.getUTCDate() + intervalDays!);
        if (due.toISOString().slice(0, 10) < today)
          add(
            'Subsanación requerida',
            'El último registro queda fuera de la periodicidad inequívoca del programa presentado.',
          );
      }
    }
  } else if (slot === 'modification') {
    must(
      'isModificationAuthorization',
      'No se identificó una aprobación/autorización/certificación expresa de la modificación.',
      'El documento no demuestra una aprobación/autorización/certificación de la modificación.',
    );
  } else if (slot === 'anchor-photo') {
    must(
      'showsAnchor',
      'No se identifica claramente un punto/conector de anclaje.',
      'La fotografía no muestra un punto/conector de anclaje.',
    );
    must(
      'showsPlatformAssociation',
      'No se puede identificar su relación física con la canastilla/plataforma.',
      'El punto mostrado no está asociado a la canastilla/plataforma.',
    );
  } else if (slot === 'rescue') {
    must(
      'isPempRescuePlan',
      'No se identifica claramente un plan/procedimiento de rescate PEMP.',
      'El documento no corresponde a un plan/procedimiento de rescate PEMP.',
    );
    must(
      'hasApprovalEvidence',
      'No se identifica evidencia de aprobación del plan.',
      'El plan no presenta evidencia de aprobación.',
    );
    must(
      'hasMultipleScenarios',
      'No se identifican varios escenarios de emergencia PEMP.',
      'El plan no contempla varios escenarios de emergencia asociados a PEMP.',
    );
    must(
      'hasApplicableRescueModalities',
      'Se menciona rescate, pero no se identifican modalidades aplicables.',
      'El plan no contempla modalidades de rescate aplicables.',
    );
  } else if (slot === 'plan-photo') {
    must(
      'showsPhysicalEmergencyPlan',
      'No se identifica con claridad un plan de emergencia físico.',
      'La fotografía no muestra un plan/documento físico correspondiente.',
    );
    if (f.showsPlanOnEquipment !== true)
      add(
        'Información insuficiente',
        'No se identifica con claridad la ubicación física del plan en la PEMP.',
        'Adjunte una fotografía del plan visible en su ubicación dentro del equipo.',
      );
  } else if (slot === 'dissemination') {
    must(
      'isDisseminationRecord',
      'No se identifica un registro de difusión/capacitación.',
      'El archivo no corresponde a un registro de difusión/capacitación.',
    );
    must(
      'coversPemp',
      'No se identifica la temática PEMP en el registro.',
      'El registro no contempla PEMP ni una denominación equivalente.',
    );
    must(
      'coversRescueOrEmergencyPlan',
      'No se identifica la difusión del plan/rescate de emergencias.',
      'El registro no contempla el plan de rescate/respuesta ante emergencias PEMP.',
    );
    must(
      'hasParticipants',
      'No se identifican participantes en el registro.',
      'El registro no contiene participantes/personas capacitadas.',
    );
    must(
      'hasParticipationEvidence',
      'No se identifica evidencia de participación.',
      'No se demuestra participación mediante firmas, asistencia digital o equivalente.',
    );
  } else if (slot === 'competence') {
    if (snapshot.targetEquipmentMissing)
      add(
        'Información insuficiente',
        'El equipo seleccionado no está disponible para comprobar el alcance.',
        'Guarde o seleccione un equipo disponible y vuelva a presentar el expediente.',
      );
    must(
      'isPempCompetenceCertificate',
      'No se identifica capacitación/competencia para operación PEMP.',
      'El archivo no acredita formación para operación PEMP.',
    );
    const actual = typeof f.operatorName === 'string' ? person(f.operatorName) : undefined;
    if (!actual)
      add(
        'Información insuficiente',
        'No se pudo identificar inequívocamente al operador del certificado.',
      );
    else if (actual !== person(snapshot.data.name ?? '')) {
      const expected = person(snapshot.data.name ?? '').split(' '),
        found = actual.split(' ');
      if (found.every((v) => expected.includes(v)) || expected.every((v) => found.includes(v)))
        add(
          'Información insuficiente',
          'El nombre identificado está incompleto para confirmar la identidad del operador.',
        );
      else
        add(
          'Prevalidación con observaciones',
          'El certificado corresponde a un operador distinto del registrado.',
          'Presente la constancia correspondiente al operador registrado.',
        );
    }
    const groups = Array.isArray(f.scopeGroups) ? f.scopeGroups : [],
      types = Array.isArray(f.scopeTypes) ? f.scopeTypes : [],
      kinds = Array.isArray(f.equipmentKinds) ? f.equipmentKinds : [];
    const targets = snapshot.intendedEquipment?.length
      ? snapshot.intendedEquipment
      : [snapshot.data];
    for (const target of targets) {
      const group = target.group?.match(/[AB]$/)?.[0],
        type = target.pempType?.match(/[123]$/)?.[0],
        kind = equipmentKind(target.equipmentType ?? target.scope ?? '');
      if (
        (groups.length && group && !groups.includes(group)) ||
        (types.length && type && !types.includes(type)) ||
        (kinds.length && kind && !kinds.includes(kind) && !kinds.includes('all-pemp'))
      ) {
        add(
          'Prevalidación con observaciones',
          'El alcance PEMP del certificado es inequívocamente diferente e incompatible con el equipo/alcance previsto.',
          'Presente formación para el alcance requerido o someta el caso a revisión humana.',
        );
        break;
      }
      if (
        f.coversAllPemp !== true &&
        ((!groups.length && !kinds.length) || (!group && !kind) || (!groups.length && !kind))
      )
        add(
          'Información insuficiente',
          'El alcance identificado no permite establecer correspondencia con el equipo/alcance previsto.',
        );
    }
  } else if (!slot.startsWith('alternative-photo')) {
    must(
      'showsRequestedComponent',
      'No se identifica claramente el componente solicitado.',
      'La fotografía corresponde a otro componente.',
    );
    if (slot.startsWith('srl-class-')) {
      const needed = slot.endsWith('1') ? '1' : '2';
      if (typeof f.identifiedClass !== 'string')
        add(
          'Información insuficiente',
          'No se pudo identificar la clase del SRL-P en su etiqueta.',
          'Adjunte una fotografía del equipo y de su etiqueta legible.',
        );
      else if (f.identifiedClass !== needed)
        add(
          'Subsanación requerida',
          'La clase identificada del SRL-P no corresponde al componente solicitado.',
        );
    }
  }
  if (a.interpretationAmbiguous)
    add(
      'Información insuficiente',
      'La evidencia contiene información contradictoria que no permite concluir responsablemente.',
      'Presente información inequívoca o continúe a revisión humana.',
    );
  if (a.hasObservations)
    add(
      'Información insuficiente',
      'La evidencia presentada está incompleta para confirmar su alcance.',
      'Complete la evidencia o continúe a revisión humana.',
    );
  return p;
}
function positiveInteger(v: Facts[string] | undefined) {
  if (typeof v !== 'string' || !/^\d{1,4}$/.test(v)) return;
  const n = Number(v);
  return n > 0 && n <= 3660 ? n : undefined;
}
function person(v: string) {
  return (
    uppercaseWithoutAccents(v)
      .match(/\p{L}+/gu)
      ?.sort()
      .join(' ') ?? ''
  );
}
function equipmentKind(v: string) {
  return /tijera|scissor/i.test(v)
    ? 'scissor'
    : /brazo|telescop|articul|boom/i.test(v)
      ? 'boom'
      : /mastil|vertical/i.test(v)
        ? 'vertical'
        : undefined;
}
export function evaluateExtended(
  def: AltinaEvaluator,
  snapshot: AltinaSnapshot,
  evidence: Parameters<AltinaEvaluator['evaluate']>[1],
  assessments: AltinaDocumentAssessment[],
  today: string,
) {
  const response = snapshot.responses[def.requirementId];
  const parts = evidence.map((e) =>
    assessExtended(
      e.slotId,
      assessments.find((a) => a.evidenceId === e.archivoId),
      snapshot,
      today,
    ),
  );
  const alternative = response?.answer === alternativeAnswer;
  if (alternative)
    parts.push({
      slotId: 'human-decision',
      label: 'Solución alternativa',
      outcome: 'Información insuficiente',
      findings: ['Pendiente de decisión humana. Altina no aprueba la solución alternativa.'],
      action: 'Continúe a revisión humana para la decisión sobre la solución propuesta.',
    });
  return {
    requirementId: def.requirementId,
    logicVersion: def.version,
    outcome: severity.find((o) => parts.some((p) => p.outcome === o)) ?? 'Prevalidación conforme',
    parts,
    findings: parts.flatMap((p) => p.findings),
    ...(alternative ? { humanDecisionRequired: true } : {}),
    evidence: evidence.map((e) => ({
      evidenceId: e.archivoId,
      slotId: e.slotId,
      evidenceVersion: e.version,
      analyzed: assessments.find((a) => a.evidenceId === e.archivoId)?.analyzed ?? false,
      hash: assessments.find((a) => a.evidenceId === e.archivoId)?.hash,
    })),
  };
}

import type { Requirement, RequirementVersion } from './models';
const slot = (id: string, label: string, format?: 'pdf' | 'image') => ({ id, label, format });
const eq = (
  suffix: string,
  section: string,
  title: string,
  text: string,
  options: Partial<Requirement> = {},
): Requirement => ({ id: `PEMP-EQ-${suffix}`, section, title, text, evidence: [], ...options });
export const equipmentRequirementsV1: RequirementVersion = {
  id: 'PEMP-EQUIPO-v1',
  type: 'pemp-equipment',
  requirements: [
    eq(
      'II-01',
      'II. Requisitos del equipo',
      'II.1. Certificado de operatividad',
      'Certificado de operatividad vigente, máximo un año o según fabricante.',
      {
        allowNA: true,
        evidence: [slot('certificate', 'Certificado de operatividad')],
        naEvidence: [slot('factory', 'Certificado de calidad o conformidad de fábrica')],
        extra: 'new-equipment',
      },
    ),
    eq(
      'II-02',
      'II. Requisitos del equipo',
      'II.2. Manual del fabricante',
      'Manual de operación del fabricante, impreso y disponible en el equipo.',
      {
        evidence: [
          slot('manual', 'Manual del fabricante en PDF', 'pdf'),
          slot(
            'manual-photo',
            'Fotografía donde se evidencie que el manual impreso se encuentra disponible en el equipo',
            'image',
          ),
        ],
      },
    ),
    eq(
      'II-03',
      'II. Requisitos del equipo',
      'II.3. Programa de mantenimiento e inspecciones',
      'Programa de Mantenimiento e Inspecciones.',
      { evidence: [slot('program', 'Programa de Mantenimiento e Inspecciones')] },
    ),
    eq(
      'II-04',
      'II. Requisitos del equipo',
      'II.4. Registros de mantenimiento e inspecciones',
      'Registros de mantenimiento e inspecciones actualizados.',
      { evidence: [slot('records', 'Registros de mantenimiento e inspecciones')] },
    ),
    eq(
      'II-05',
      'II. Requisitos del equipo',
      'II.5. Modificaciones',
      'Modificaciones aprobadas o certificadas por el fabricante, cuando existan.',
      {
        allowNA: true,
        evidence: [slot('modification', 'Aprobación o certificación del fabricante')],
      },
    ),
    eq(
      'II-06',
      'II. Requisitos del equipo',
      'II.6. Puerta de acceso',
      'Sistema de acceso con puerta de cierre automático, por resorte o gravedad, que impida la apertura accidental hacia el exterior.',
      {
        proposed: 'Requisito institucional propuesto – pendiente de validación técnica.',
        evidence: [slot('door', 'Fotografía de la puerta de acceso a la canastilla', 'image')],
      },
    ),
    eq(
      'II-06A',
      'II. Requisitos del equipo',
      'II.6A. Conector de anclaje',
      'Conector de anclaje de la plataforma identificado y en condiciones seguras.',
      { extra: 'anchor' },
    ),
    eq(
      'II-07',
      'II. Requisitos del equipo',
      'II.7. Controles y dispositivos',
      'Controles de operación, emergencia, alarmas y dispositivos de seguridad operativos.',
      { declaration: true },
    ),
    eq(
      'II-08',
      'II. Requisitos del equipo',
      'II.8. Condiciones del equipo',
      'Componentes estructurales, hidráulicos, eléctricos, frenos y estabilizadores en condiciones seguras.',
      { declaration: true },
    ),
    eq(
      'III-09',
      'III. Respuesta ante emergencias',
      'III.9. Plan y/o procedimiento de rescate',
      'Plan y/o Procedimiento de Rescate aprobado por la empresa y validado por una persona competente TEA.',
      {
        evidence: [
          slot(
            'rescue',
            'Plan y/o Procedimiento de Rescate (debe contemplar todos los elementos exigidos del plan y/o procedimiento)',
          ),
        ],
      },
    ),
    eq(
      'III-10',
      'III. Respuesta ante emergencias',
      'III.10. Falla de controles',
      'El Plan de Respuesta a Emergencias incluye el escenario de rescate por falla de controles o imposibilidad de descenso de la plataforma.',
      { declaration: true },
    ),
    eq(
      'III-11',
      'III. Respuesta ante emergencias',
      'III.11. Persona suspendida',
      'El Plan de Respuesta a Emergencias incluye rescate de persona suspendida y control del tiempo de suspensión.',
      { declaration: true },
    ),
    eq(
      'III-12',
      'III. Respuesta ante emergencias',
      'III.12. Escenarios de emergencia',
      'El Plan de Respuesta a Emergencias contempla rescate por atrapamiento, volcamiento y proximidad a energía eléctrica, según corresponda.',
      { declaration: true },
    ),
    eq(
      'III-13',
      'III. Respuesta ante emergencias',
      'III.13. Modalidades de rescate',
      'El Plan contempla autorescate, rescate asistido y rescate por brigadistas, con personal capacitado.',
      { declaration: true },
    ),
    eq(
      'III-14',
      'III. Respuesta ante emergencias',
      'III.14. Comunicaciones y atención',
      'El Plan incluye comunicación de emergencias, atención médica y protección de rescatistas.',
      { declaration: true },
    ),
    eq(
      'III-15',
      'III. Respuesta ante emergencias',
      'III.15. Plan disponible en el equipo',
      'El Plan de Respuesta ante Emergencias para trabajos con equipos PEMP se encuentra impreso y disponible en el equipo.',
      {
        proposed: 'Requisito institucional adicional propuesto – pendiente de aprobación técnica.',
        evidence: [slot('plan-photo', 'Fotografía del plan impreso dentro del equipo', 'image')],
      },
    ),
    eq(
      'IV-15',
      'IV. Protección contra caídas',
      'IV.15. Sistema personal de protección',
      'Sistema personal de restricción y/o detención seleccionado según la PEMP, ubicación del anclaje e instrucciones del fabricante.',
      {
        evidence: [
          slot('datasheet', 'Ficha técnica'),
          slot('assessment', 'Evaluación del sistema de protección contra caídas'),
        ],
      },
    ),
    eq(
      'DIF-01',
      'V. Difusión',
      'Registro de difusión',
      'Registro de difusión del instructivo SGSST-I-037 – Plataformas Elevadoras Móviles de Personas y del Plan de Respuesta ante Emergencias para trabajos con equipos PEMP.',
      {
        evidence: [
          slot(
            'dissemination',
            'Registro de difusión con participantes: supervisores competentes, supervisores de seguridad, operadores PEMP y usuarios PEMP',
          ),
        ],
      },
    ),
  ],
};
export const operatorRequirementsV1: RequirementVersion = {
  id: 'PEMP-OPERADOR-v1',
  type: 'pemp-operator',
  requirements: [
    {
      id: 'PEMP-OP-01',
      section: 'II. Competencia del operador',
      title: 'OP.1. Competencia del operador',
      text: 'Certificado de competencia del operador PEMP correspondiente a la marca y modelo del equipo, según el alcance de su formación, validado según los criterios institucionales aplicables.',
      evidence: [slot('competence', 'Certificado o constancia de competencia')],
    },
  ],
};
const visibleTitles: Record<string, string> = {
  'PEMP-EQ-II-06A': 'II.7. Conector de anclaje',
  'PEMP-EQ-II-07': 'II.8. Controles y dispositivos',
  'PEMP-EQ-II-08': 'II.9. Condiciones del equipo',
  'PEMP-EQ-DIF-01': 'IV.16. Registro de Difusión',
  'PEMP-EQ-IV-15': 'IV.15. Selección del sistema personal de restricción y/o detención de caídas',
  'PEMP-OP-01': 'Certificado y/o constancia de competencia del operador PEMP',
};
export const requirementTitle = (r: Pick<Requirement, 'id' | 'title'>) =>
  visibleTitles[r.id] ?? r.title;
export const equipmentRequirements: RequirementVersion = {
  ...equipmentRequirementsV1,
  id: 'PEMP-EQUIPO-v2',
  requirements: equipmentRequirementsV1.requirements.map((r) => {
    const next = structuredClone(r);
    next.title = requirementTitle(r);
    if (r.id === 'PEMP-EQ-II-06A')
      next.evidence = [slot('anchor-photo', 'Fotografía del punto/conector de anclaje', 'image')];
    if (r.id === 'PEMP-EQ-IV-15') {
      next.personalSystem = true;
      next.evidence = [
        slot('harness', 'Arnés', 'image'),
        slot('restraint', 'Eslinga de restricción corta/regulable', 'image'),
        slot('srl-class-1', 'SRL-P Clase 1', 'image'),
        slot('srl-class-2', 'SRL-P Clase 2', 'image'),
        slot('alternative-photo', 'Sistema/equipo alternativo propuesto', 'image'),
        ...Array.from({ length: 4 }, (_, i) =>
          slot(
            `alternative-photo-${i + 2}`,
            `Fotografía adicional de la solución propuesta ${i + 2}`,
            'image',
          ),
        ),
      ];
    }
    if (r.id === 'PEMP-EQ-DIF-01') {
      next.section = 'IV. Protección contra caídas';
      next.evidence = [
        slot('dissemination', 'Registro de difusión/capacitación PEMP y plan/rescate'),
      ];
    }
    if (r.id === 'PEMP-EQ-III-13')
      next.text = 'Se han contemplado modalidades de rescate aplicables a la operación PEMP.';
    return next;
  }),
};
export const operatorRequirements: RequirementVersion = {
  ...operatorRequirementsV1,
  id: 'PEMP-OPERADOR-v2',
  requirements: operatorRequirementsV1.requirements.map((r) => ({
    ...r,
    title: requirementTitle(r),
    text: 'Certificado o constancia de competencia para operación PEMP, identidad del operador y alcance de formación.',
  })),
};
export const requirementsFor = (type: RequirementVersion['type'], versionId?: string) => {
  const current = type === 'pemp-equipment' ? equipmentRequirements : operatorRequirements;
  return versionId
    ? ([
        equipmentRequirementsV1,
        operatorRequirementsV1,
        equipmentRequirements,
        operatorRequirements,
      ].find((v) => v.id === versionId && v.type === type) ?? current)
    : current;
};

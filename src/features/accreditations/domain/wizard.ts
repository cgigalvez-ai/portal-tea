import type { Accreditation, Requirement } from './models.ts';
import { fieldsFor } from './fields.ts';
import { generalErrors, pilotRequirementErrors as requirementErrors } from './rules.ts';
export interface WizardStep {
  label: string;
  title: string;
  description: string;
  requirements: Requirement[];
}
export function wizardSteps(record: Accreditation): WizardStep[] {
  const equipment = record.type === 'pemp-equipment';
  const reqs = record.requirementsSnapshot;
  return [
    {
      label: 'Datos',
      title: equipment ? 'Datos del equipo' : 'Datos del operador',
      description: 'Identifica el expediente y completa los datos generales.',
      requirements: equipment ? [] : reqs,
    },
    ...(equipment
      ? [
          {
            label: 'Equipo',
            title: 'Requisitos del equipo',
            description: 'Documentación, condiciones y dispositivos del equipo.',
            requirements: reqs.filter((r) => r.id.startsWith('PEMP-EQ-II-')),
          },
          {
            label: 'Emergencias',
            title: 'Emergencias',
            description: 'Plan de respuesta, escenarios de rescate y disponibilidad.',
            requirements: reqs.filter((r) => r.id.startsWith('PEMP-EQ-III-')),
          },
          {
            label: 'Protección',
            title: 'Protección y difusión',
            description: 'Sistema de protección contra caídas y registro de difusión.',
            requirements: reqs.filter(
              (r) => r.id.startsWith('PEMP-EQ-IV-') || r.id.startsWith('PEMP-EQ-DIF-'),
            ),
          },
        ]
      : []),
    {
      label: 'Revisión',
      title: 'Revisión y envío',
      description: 'Revisa la información antes de continuar con la evaluación.',
      requirements: [],
    },
  ];
}
export function stepErrors(record: Accreditation, step: WizardStep, index: number) {
  return index === 0
    ? [
        ...Object.values(generalErrors(record)),
        ...step.requirements.flatMap((r) => requirementErrors(record, r)),
      ]
    : step.requirements.flatMap((r) => requirementErrors(record, r));
}
export function formCompletion(record: Accreditation) {
  const fields = fieldsFor(record.type).filter((f) => f.required);
  const errors = generalErrors(record);
  const completeFields = fields.filter((f) => record.data[f.key]?.trim() && !errors[f.key]).length;
  const completeReqs = record.requirementsSnapshot.filter(
    (r) => !requirementErrors(record, r).length,
  ).length;
  return {
    complete: completeFields + completeReqs,
    total: fields.length + record.requirementsSnapshot.length,
  };
}

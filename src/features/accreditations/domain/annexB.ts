import type { DataFields, RequirementResponse } from './models.ts';
export const annexBSource = {
  document: 'SGSST-I-037',
  version: '01',
  pages: [11, 12],
  sha256: '08e317bd2a9d4a3f6908032fd4b7c5cccbaad69804b16d4de6dbee0f8b55d5ee',
} as const;
export const personalSystemDeclaration =
  'Declaro haber considerado las recomendaciones del fabricante del equipo PEMP, los criterios establecidos en el Anexo B y los riesgos asociados a la tarea. Asimismo, declaro haber evaluado las condiciones de trabajo y seleccionado el sistema personal de restricción y/o detención de caídas que considero adecuado para evitar la exposición a una caída o detenerla, según corresponda.';
export const alternativeAnswer = 'Solución alternativa o excepción técnica' as const;
export const annexBMatrix = [
  {
    group: 'Grupo A',
    type: 'Tipo 1',
    system: 'Restricción, si el trabajador puede ser contenido dentro de la plataforma.',
    conditions: 'Detención solo si existe distancia libre suficiente.',
  },
  {
    group: 'Grupo A',
    type: 'Tipo 2',
    system: 'Restricción preferente.',
    conditions:
      'Detención solo si la configuración permite caída controlada y existe distancia libre.',
  },
  {
    group: 'Grupo A',
    type: 'Tipo 3',
    system: 'Restricción, cuando se requiera protección personal.',
    conditions:
      'No usar detención sin distancia libre suficiente; Clase 1 solo si el fabricante lo permite.',
  },
  {
    group: 'Grupo B',
    type: 'Tipo 1',
    system: 'Restricción como mínimo.',
    conditions: 'Puede requerir restricción + detención por riesgo de eyección.',
  },
  {
    group: 'Grupo B',
    type: 'Tipo 2',
    system:
      'Restricción + detención, cuando exista riesgo de eyección o movilidad dentro de la canastilla.',
    conditions:
      'Clase 2 con anclaje bajo dorsal o borde expuesto; Clase 1 solo con anclaje superior.',
  },
  {
    group: 'Grupo B',
    type: 'Tipo 3',
    system: 'Restricción + detención como criterio preferente.',
    conditions:
      'Restricción durante operación/desplazamiento; detención si la tarea exige movilidad. Clase 1 solo con anclaje superior y compatible.',
  },
] as const;
export function annexBRecommendation(
  data: DataFields,
  anchor: string,
  configuration?: RequirementResponse['systemConfiguration'],
  exposedEdge = false,
) {
  const row = annexBMatrix.find((r) => r.group === data.group && r.type === data.pempType);
  const position =
    anchor === 'Por encima del anillo dorsal del arnés'
      ? 'above'
      : anchor === 'Por debajo del anillo dorsal del arnés'
        ? 'below'
        : undefined;
  if (!row || !position) return undefined;
  const edgeClass2 = row.group === 'Grupo B' && row.type === 'Tipo 2' && exposedEdge;
  const srl = position === 'above' && !edgeClass2 ? 'srl-class-1' : 'srl-class-2';
  return {
    ...row,
    source: annexBSource,
    position,
    allowsExposedEdge: row.group === 'Grupo B' && row.type === 'Tipo 2' && position === 'above',
    srl,
    components: configuration
      ? // Owner confirmed harness + its evidence for B/Type 2 despite its omission in the source row.
        ['harness', 'restraint', ...(configuration === 'combined' ? [srl] : [])]
      : [],
    conditions:
      row.conditions +
      ' La selección final requiere considerar distancia libre, movilidad, bordes e instrucciones del fabricante; Grupo/Tipo/Anclaje no bastan por sí solos.',
  };
}

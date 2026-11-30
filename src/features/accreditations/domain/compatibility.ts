import type { Accreditation } from './models';
import { validityIssue } from './rules.ts';

export interface PempCompatibilityPolicy {
  version: string;
  evaluateRestrictions(
    equipment: Accreditation,
    operator: Accreditation,
  ): {
    decision: 'compatible' | 'incompatible' | 'unknown';
    reasons: string[];
  };
}
/** Baseline comparison stays exact; unspecified restrictions never imply authorization. */
export const defaultPempCompatibilityPolicy: PempCompatibilityPolicy = {
  version: 'PEMP-COMPATIBILITY-v1',
  evaluateRestrictions: (equipment, operator) => {
    const restrictions = [
      ...(equipment.operatingRestrictions ?? []),
      ...(operator.operatingRestrictions ?? []),
    ].filter((v) => v.trim());
    return restrictions.length
      ? {
          decision: 'unknown',
          reasons: ['Existen restricciones operativas que requieren validación técnica.'],
        }
      : { decision: 'compatible', reasons: [] };
  },
};
export function verifyQualification(
  equipment: Accreditation,
  operator: Accreditation,
  policy: PempCompatibilityPolicy = defaultPempCompatibilityPolicy,
) {
  const reasons = [
    validityIssue(equipment) ? `Equipo: ${validityIssue(equipment)}` : '',
    validityIssue(operator) ? `Operador: ${validityIssue(operator)}` : '',
  ].filter(Boolean);
  if (equipment.type !== 'pemp-equipment' || operator.type !== 'pemp-operator')
    reasons.push('Selecciona un equipo y un operador independientes.');
  if (reasons.length) return { result: 'NO HABILITADO', reasons };
  if (operator.operatorAuthorizations) {
    const association = operator.operatorAuthorizations.find((r) => r.equipmentId === equipment.id);
    if (!association)
      return {
        result: 'NO HABILITADO',
        reasons: ['El operador no está acreditado para este equipo.'],
      };
    if (
      association.equipmentVersion !== equipment.version ||
      association.equipmentCode !== equipment.code
    )
      return {
        result: 'REQUIERE VALIDACIÓN TÉCNICA',
        reasons: ['La acreditación del equipo cambió. Debe revisarse la asociación.'],
      };
    const restrictions = policy.evaluateRestrictions(equipment, operator);
    if (restrictions.decision !== 'compatible')
      return { result: 'REQUIERE VALIDACIÓN TÉCNICA', reasons: restrictions.reasons };
    return {
      result: 'HABILITADO',
      reasons: ['Operador acreditado para este equipo; ambas acreditaciones están vigentes.'],
    };
  }
  const keys = ['group', 'pempType', 'brand', 'model'];
  const missing = keys.filter((k) => !equipment.data[k]?.trim() || !operator.data[k]?.trim());
  if (missing.length)
    return {
      result: 'REQUIERE VALIDACIÓN TÉCNICA',
      reasons: ['Alcance insuficiente para comparar grupo, tipo, marca y modelo.'],
    };
  const norm = (s: string) => s.trim().normalize('NFKC').toLocaleLowerCase('es');
  if (keys.some((k) => norm(equipment.data[k]) !== norm(operator.data[k])))
    return {
      result: 'NO HABILITADO',
      reasons: ['El grupo, tipo, marca o modelo no coincide con el alcance del operador.'],
    };
  const restrictionCheck = policy.evaluateRestrictions(equipment, operator);
  if (restrictionCheck.decision !== 'compatible')
    return {
      result:
        restrictionCheck.decision === 'incompatible'
          ? 'NO HABILITADO'
          : 'REQUIERE VALIDACIÓN TÉCNICA',
      reasons: restrictionCheck.reasons,
    };
  if (!operator.compatibilityValidated)
    return {
      result: 'REQUIERE VALIDACIÓN TÉCNICA',
      reasons: ['La regla de compatibilidad y el alcance requieren validación técnica autorizada.'],
    };
  return {
    result: 'HABILITADO',
    reasons: ['Operador acreditado, equipo acreditado y alcance compatible.'],
  };
}

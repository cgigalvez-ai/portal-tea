import type { Accreditation, AccreditationType } from './models';
export const displayBrand = (data: Record<string, string>) =>
  data.brand === 'Otro' ? data.brandOther || 'Otro' : data.brand;
export const equipmentVisibleStatuses = [
  'Borrador',
  'En revisión',
  'Observado',
  'Acreditado',
  'Rechazado',
  'Vencido',
  'Suspendido',
] as const;
export function visibleStatus(record: Accreditation, now = Date.now()): string {
  if (
    record.status === 'Acreditado' &&
    record.validity?.expiresAt &&
    Date.parse(record.validity.expiresAt) <= now
  )
    return 'Vencido';
  if (record.type === 'pemp-operator') return record.status;
  if (
    [
      'Presentado',
      'En prevalidación',
      'Subsanación presentada',
      'Conforme documentalmente',
      'En revisión humana',
      'Aprobado',
    ].includes(record.status)
  )
    return 'En revisión';
  return record.status;
}
export const recordPath = (type: AccreditationType) =>
  `/acreditaciones/pemp/${type === 'pemp-equipment' ? 'equipos' : 'operadores'}`;
export const recordName = (a: { data: Record<string, string>; type: AccreditationType }) =>
  a.type === 'pemp-equipment'
    ? [displayBrand(a.data), a.data.model, a.data.serial].filter(Boolean).join(' / ') ||
      'Equipo sin identificar'
    : a.data.name || 'Operador sin identificar';

export function statusTone(status: string): 'neutral' | 'warning' | 'danger' | 'success' {
  if (status === 'Acreditado') return 'success';
  if (['Observado', 'Rechazado', 'Suspendido', 'Vencido'].includes(status)) return 'danger';
  if (
    [
      'En revisión',
      'En revisión humana',
      'Presentado',
      'En prevalidación',
      'Subsanación presentada',
      'Conforme documentalmente',
      'Aprobado',
    ].includes(status)
  )
    return 'warning';
  return 'neutral';
}

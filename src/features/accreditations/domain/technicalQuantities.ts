export type QuantityField = 'capacity' | 'height';
export type TechnicalUnit = 'kg' | 'lb' | 'm' | 'ft';
export interface TechnicalQuantity {
  value: number;
  unit: TechnicalUnit;
  canonical: number;
}
export const quantityUnits = { capacity: ['kg', 'lb'], height: ['m', 'ft'] } as const;
/** Absolute tolerances in canonical units; never inferred or calculated by AI. */
export const quantityTolerance = { capacity: 0.1, height: 0.05 } as const;
const factors = { kg: 1, lb: 0.45359237, m: 1, ft: 0.3048 } as const;
export function parseTechnicalQuantity(
  raw: string,
  field: QuantityField,
  explicitUnit?: string,
): TechnicalQuantity | undefined {
  if (typeof raw !== 'string' || raw.length > 80) return;
  const match = raw.match(/^\s*(\d+(?:[.,]\d+)?)\s*(kg\.?|lbs?\.?|m\.?|ft\.?)?\s*$/i);
  if (!match) return;
  const normalizeUnit = (u: string) => u.toLowerCase().replace(/\.$/, '').replace(/^lbs$/, 'lb');
  const inline = match[2] ? normalizeUnit(match[2]) : undefined;
  const explicit = explicitUnit ? normalizeUnit(explicitUnit) : undefined;
  const unit = (explicit || inline || quantityUnits[field][0]) as TechnicalUnit;
  if (
    !(quantityUnits[field] as readonly string[]).includes(unit) ||
    (inline && explicit && inline !== explicit)
  )
    return;
  const value = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0 || value > 1e9) return;
  return { value, unit, canonical: value * factors[unit] };
}
export function compareTechnicalQuantity(
  actual: { value: string; unit: string } | undefined,
  expected: string,
  field: QuantityField,
  expectedUnit?: string,
) {
  if (!actual) return 'NOT_AVAILABLE' as const;
  if (!actual.unit) return 'UNKNOWN' as const;
  const a = parseTechnicalQuantity(actual.value, field, actual.unit),
    b = parseTechnicalQuantity(expected, field, expectedUnit);
  if (!a || !b) return 'UNKNOWN' as const;
  return Math.abs(a.canonical - b.canonical) <= quantityTolerance[field] + 1e-9
    ? ('MATCH' as const)
    : ('MISMATCH' as const);
}
export function displayTechnicalQuantity(data: Record<string, string>, field: QuantityField) {
  const quantity = parseTechnicalQuantity(data[field] ?? '', field, data[`${field}Unit`]);
  return quantity ? `${quantity.value} ${quantity.unit}` : data[field] || 'Sin definir';
}
/** Explicit labeled measurements only. Repeated contradictory values remain unknown. */
export function extractTechnicalQuantities(text: string) {
  const source = text.normalize('NFD').replace(/\p{M}/gu, '');
  const result: Partial<Record<QuantityField, { value: string; unit: string }>> = {};
  const patterns = {
    capacity:
      /(?:capacidad(?:\s+nominal)?|rated\s+(?:load|capacity))\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(kg\.?|lbs?\.?)/gi,
    height:
      /(?:altura(?:\s+maxima)?(?:\s+de\s+trabajo)?|max(?:imum)?\s+working\s+height)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(m\.?|ft\.?)/gi,
  };
  for (const key of ['capacity', 'height'] as const) {
    const values = [...source.matchAll(patterns[key])].map((m) => ({
      value: m[1].replace(',', '.'),
      unit: m[2].toLowerCase().replace(/\.$/, '').replace(/^lbs$/, 'lb'),
    }));
    const unique = [...new Map(values.map((v) => [`${v.value}/${v.unit}`, v])).values()];
    if (unique.length === 1) result[key] = unique[0];
    else if (unique.length > 1) result[key] = { value: '', unit: '' };
  }
  return result;
}

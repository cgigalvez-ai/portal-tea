import { isoDate } from './deterministicEvidence.ts';
import { oneYearAfter } from './equipmentApproval.ts';
/** The calendar-year rule is independent of accreditation validity and AI. */
export function certificateValidity(
  facts: {
    inspectedOn?: string;
    inspectionDateAmbiguous?: boolean;
    issuedOn?: string;
    expiresOn?: string;
  },
  today: string,
) {
  if (facts.expiresOn && isoDate(facts.expiresOn) === facts.expiresOn && facts.expiresOn < today)
    return {
      state: 'EXPIRED' as const,
      reason: 'Certificado fuera de vigencia: la fecha de vencimiento explícita ya fue superada.',
    };
  if (facts.inspectionDateAmbiguous)
    return {
      state: 'UNKNOWN' as const,
      reason: 'La fecha de inspección no puede determinarse inequívocamente.',
    };
  const base = facts.inspectedOn || facts.issuedOn;
  if (!base || isoDate(base) !== base)
    return {
      state: 'UNKNOWN' as const,
      reason: 'No se identificó una fecha inequívoca de inspección o emisión.',
    };
  if (base > today)
    return {
      state: 'INVALID' as const,
      base,
      reason: 'La fecha de inspección o emisión es futura.',
    };
  const limit = oneYearAfter(base).slice(0, 10);
  return today > limit
    ? {
        state: 'EXPIRED' as const,
        base,
        limit,
        reason: 'Certificado fuera de vigencia: supera un año desde la inspección o emisión.',
      }
    : { state: 'VALID' as const, base, limit };
}
/** Ranges are inclusive; only matching prefix/suffix and equal-width decimal identifiers are comparable. */
export function serialWithinRange(serial: string, range?: { start: string; end: string }) {
  if (!range) return 'NOT_AVAILABLE' as const;
  const parse = (s: string) =>
    s
      .normalize('NFKC')
      .trim()
      .toUpperCase()
      .match(/^([A-Z-]*)(\d+)([A-Z-]*)$/);
  const value = parse(serial),
    start = parse(range.start),
    end = parse(range.end);
  if (
    !value ||
    !start ||
    !end ||
    [value, start, end].some(
      (m) => m[1] !== start[1] || m[3] !== start[3] || m[2].length !== start[2].length,
    )
  )
    return 'UNKNOWN' as const;
  const n = BigInt(value[2]),
    lo = BigInt(start[2]),
    hi = BigInt(end[2]);
  if (lo > hi) return 'UNKNOWN' as const;
  return n >= lo && n <= hi ? ('MATCH' as const) : ('MISMATCH' as const);
}

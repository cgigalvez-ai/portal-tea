import type { Accreditation } from './models.ts';
export interface PreparedObservation {
  text: string;
  requirementId?: string;
  observationId?: string;
}
export type CorrectionDecision = { kind: 'corrected' } | { kind: 'return'; text: string };
export function reviewDecisionSummary(
  record: Accreditation,
  decisions: Record<string, CorrectionDecision>,
  observations: PreparedObservation[],
) {
  const pending = record.observations.filter((o) => !o.resolved);
  const unreviewed = pending.filter((o) => !o.reply || !decisions[o.id]);
  const invalid = pending.filter((o) => {
    const d = decisions[o.id];
    return d?.kind === 'return' && (d.text.trim().length < 5 || d.text.trim().length > 4000);
  });
  const returns: PreparedObservation[] = pending.flatMap((o) => {
    const d = decisions[o.id];
    return d?.kind === 'return'
      ? [{ observationId: o.id, requirementId: o.requirementId, text: d.text.trim() }]
      : [];
  });
  const corrected = pending.filter((o) => o.reply && decisions[o.id]?.kind === 'corrected');
  const preview = {
    ...record,
    observations: record.observations.map((o) =>
      corrected.some((c) => c.id === o.id) ? { ...o, resolved: true } : o,
    ),
  };
  return {
    pending,
    unreviewed,
    invalid,
    corrected,
    preview,
    outgoing: [...returns, ...observations],
  };
}

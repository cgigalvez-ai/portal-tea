import type { Accreditation, ReviewObservation } from './models';
import { fieldsFor } from './fields.ts';
import { requirementTitle } from './requirements.ts';
/** Compare immutable presentation data with current content. No user comments are synthesized. */
export function correctionChanges(
  record: Accreditation,
  observation?: ReviewObservation,
): string[] {
  const baseline = observation
    ? (record.submittedSnapshots?.find(
        (s) =>
          s.version ===
          (observation.correctionRequests?.at(-1)?.version ?? observation.contentVersion),
      ) ?? record.submittedSnapshots?.at(-1))
    : record.submittedSnapshots?.at(-1);
  if (!baseline) return [];
  const changes: string[] = [];
  const rid = observation?.requirementId;
  for (const field of fieldsFor(record.type))
    if ((record.data[field.key] ?? '') !== (baseline.data[field.key] ?? ''))
      changes.push(`Dato actualizado: ${field.label}.`);
  const requirements = record.requirementsSnapshot.filter((r) => !rid || r.id === rid);
  const content = (response: Accreditation['responses'][string] | undefined) =>
    JSON.stringify(
      response
        ? Object.fromEntries(
            Object.entries(response).filter(
              ([key]) => !['declaredAt', 'declaredBy', 'expedienteId'].includes(key),
            ),
          )
        : null,
    );
  for (const r of requirements) {
    if (content(record.responses[r.id]) !== content(baseline.responses[r.id]))
      changes.push(`Respuesta actualizada: ${requirementTitle(r)}.`);
    const previous = baseline.evidence.filter((e) => !e.archived && e.requisitoId === r.id),
      current = record.evidence.filter((e) => !e.archived && e.requisitoId === r.id);
    for (const e of current)
      if (!previous.some((old) => old.archivoId === e.archivoId && old.version === e.version))
        changes.push(`Archivo agregado o reemplazado en ${requirementTitle(r)}: ${e.filename}.`);
    for (const e of previous)
      if (!current.some((next) => next.archivoId === e.archivoId && next.version === e.version))
        changes.push(`Archivo retirado o reemplazado en ${requirementTitle(r)}: ${e.filename}.`);
  }
  return changes;
}

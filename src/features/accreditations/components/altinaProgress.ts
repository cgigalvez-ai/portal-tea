import type { AltinaPrevalidationResult } from '../domain/altina';
export function altinaProgress(
  run: AltinaPrevalidationResult,
  evaluators: readonly { requirementId: string }[],
) {
  const ids = [...new Set(evaluators.map((e) => e.requirementId))];
  const completed = new Set(
    run.results.map((r) => r.requirementId).filter((id) => ids.includes(id)),
  );
  return {
    total: ids.length,
    completed: completed.size,
    percentage: ids.length ? Math.round((completed.size / ids.length) * 100) : null,
    items: ids.map((id) => ({
      id,
      state: completed.has(id)
        ? ('done' as const)
        : run.activeRequirement === id
          ? ('active' as const)
          : ('pending' as const),
    })),
  };
}

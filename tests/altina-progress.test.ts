import test from 'node:test';
import assert from 'node:assert/strict';
import { altinaProgress } from '../src/features/accreditations/components/altinaProgress.ts';
import type { AltinaPrevalidationResult } from '../src/features/accreditations/domain/altina.ts';
test('Altina progress counts completed evaluators, including observations/corrections, not approvals or provider requests', () => {
  const run = {
    state: 'Procesando',
    activeRequirement: 'C',
    results: [
      { requirementId: 'A', outcome: 'Subsanación requerida' },
      { requirementId: 'B', outcome: 'Información insuficiente' },
      { requirementId: 'B' },
      { requirementId: 'OLD' },
    ],
  } as AltinaPrevalidationResult;
  const progress = altinaProgress(run, [
    { requirementId: 'A' },
    { requirementId: 'B' },
    { requirementId: 'C' },
  ]);
  assert.equal(progress.completed, 2);
  assert.equal(progress.total, 3);
  assert.equal(progress.percentage, 67);
  assert.equal(progress.items[2].state, 'active');
  const expanded = altinaProgress(run, [
    { requirementId: 'A' },
    { requirementId: 'B' },
    { requirementId: 'C' },
    { requirementId: 'D' },
  ]);
  assert.equal(expanded.total, 4);
  assert.equal(expanded.percentage, 50);
});
test('A completed active ID wins over transient progress metadata; an empty registry never invents 100%', () => {
  const run = {
    results: [{ requirementId: 'A' }],
    activeRequirement: 'A',
  } as AltinaPrevalidationResult;
  assert.equal(altinaProgress(run, [{ requirementId: 'A' }]).items[0].state, 'done');
  assert.equal(altinaProgress(run, []).percentage, null);
});

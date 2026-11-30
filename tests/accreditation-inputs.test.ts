import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decimalInput,
  uppercaseWithoutAccents,
} from '../src/features/accreditations/domain/inputFormat.ts';
import {
  visibleStatus,
  equipmentVisibleStatuses,
} from '../src/features/accreditations/domain/display.ts';
import { equipmentFixture } from './fixtures/equipment.ts';

test('numeric input accepts integers, converts comma and prevents a second decimal without changing magnitude', () => {
  for (const [input, expected] of [
    ['400', '400'],
    ['400.5', '400.5'],
    ['400.56', '400.5'],
    ['400,5', '400.5'],
    ['400,56', '400.5'],
    ['', ''],
    ['0.1', '0.1'],
  ])
    assert.equal(decimalInput(input, '12'), expected);
  for (const input of ['400..5', '4,000.5', '4e2', '-400', 'text'])
    assert.equal(decimalInput(input, '12'), '12');
  assert.equal(uppercaseWithoutAccents('josé muñoz pérez'), 'JOSE MUÑOZ PEREZ');
});

test('equipment list collapses review steps, derives expiration and preserves operator states', () => {
  const record = equipmentFixture();
  assert.equal(equipmentVisibleStatuses.length, 7);
  for (const status of [
    'Presentado',
    'En revisión humana',
    'Subsanación presentada',
    'Conforme documentalmente',
  ] as const)
    assert.equal(visibleStatus({ ...record, status }), 'En revisión');
  assert.equal(
    visibleStatus({ ...record, type: 'pemp-operator', status: 'Conforme documentalmente' }),
    'Conforme documentalmente',
  );
  assert.equal(
    visibleStatus(
      {
        ...record,
        status: 'Acreditado',
        validity: {
          accreditedAt: '2025-01-01',
          expiresAt: '2026-01-01',
          expiryPolicyConfirmed: true,
        },
      },
      Date.parse('2026-11-01'),
    ),
    'Vencido',
  );
});

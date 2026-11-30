import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTechnicalQuantity,
  compareTechnicalQuantity,
  displayTechnicalQuantity,
  extractTechnicalQuantities,
} from '../src/features/accreditations/domain/technicalQuantities.ts';
import { generalErrors } from '../src/features/accreditations/domain/rules.ts';
import { equipmentFixture } from './fixtures/equipment.ts';
for (const [raw, field, unit, canonical] of [
  ['453.5 kg.', 'capacity', 'kg', 453.5],
  ['1000 lbs', 'capacity', 'lb', 453.59237],
  ['18 m.', 'height', 'm', 18],
  ['60 ft', 'height', 'ft', 18.288],
  ['45,2 kg', 'capacity', 'kg', 45.2],
] as const)
  test(`historical quantity ${raw} parses without mutating a record`, () => {
    const q = parseTechnicalQuantity(raw, field);
    assert.equal(q?.unit, unit);
    assert.ok(Math.abs(q!.canonical - canonical) < 1e-9);
  });
for (const raw of [
  '-1 kg',
  '0 kg',
  'Infinity kg',
  '1e3 kg',
  '1000 lb extra',
  '<script>10</script> kg',
  '1,000,000 kg',
  '10 kg m',
])
  test(`unsafe or ambiguous quantity rejected: ${raw}`, () =>
    assert.equal(parseTechnicalQuantity(raw, 'capacity'), undefined));
test('canonical conversion uses explicit absolute tolerances without equality or relative guesses', () => {
  assert.equal(
    compareTechnicalQuantity({ value: '1000', unit: 'lb' }, '453.5', 'capacity', 'kg'),
    'MATCH',
  );
  assert.equal(
    compareTechnicalQuantity({ value: '60', unit: 'ft' }, '18.3', 'height', 'm'),
    'MATCH',
  );
  assert.equal(
    compareTechnicalQuantity({ value: '60', unit: 'ft' }, '18', 'height', 'm'),
    'MISMATCH',
  );
  assert.equal(
    compareTechnicalQuantity({ value: '1000', unit: 'lb' }, '453.4', 'capacity', 'kg'),
    'MISMATCH',
  );
  assert.equal(compareTechnicalQuantity(undefined, '100', 'capacity'), 'NOT_AVAILABLE');
  assert.equal(compareTechnicalQuantity({ value: '100', unit: '' }, '100', 'capacity'), 'UNKNOWN');
  assert.equal(parseTechnicalQuantity('1000 lbs', 'capacity', 'kg'), undefined);
  assert.equal(parseTechnicalQuantity('60 ft', 'capacity'), undefined);
});
test('optional secondary measurements are extracted only with explicit labels/units, never from unrelated numbers', () => {
  assert.deepEqual(
    extractTechnicalQuantities('Capacidad nominal: 1000 lbs\nAltura máxima de trabajo: 60 ft'),
    { capacity: { value: '1000', unit: 'lb' }, height: { value: '60', unit: 'ft' } },
  );
  assert.deepEqual(extractTechnicalQuantities('Serie: 1000\nModelo: 600S\nMedida: 18'), {});
  assert.deepEqual(extractTechnicalQuantities('Capacidad: 500 kg\nCapacidad: 250 kg').capacity, {
    value: '',
    unit: '',
  });
});
test('historical inline quantities remain valid; new unit fields are separate, validated and correctly displayed', () => {
  const record = equipmentFixture();
  record.data.capacity = '1000 lbs';
  record.data.height = '60 ft';
  const before = JSON.stringify(record);
  assert.equal(generalErrors(record).capacity, undefined);
  assert.equal(generalErrors(record).height, undefined);
  assert.equal(displayTechnicalQuantity(record.data, 'capacity'), '1000 lb');
  assert.equal(JSON.stringify(record), before);
  record.data.capacity = '1000';
  record.data.capacityUnit = 'lb';
  record.data.height = '60';
  record.data.heightUnit = 'ft';
  assert.equal(generalErrors(record).capacity, undefined);
  assert.equal(displayTechnicalQuantity(record.data, 'height'), '60 ft');
  record.data.capacityUnit = 'ft';
  assert.ok(generalErrors(record).capacity);
});

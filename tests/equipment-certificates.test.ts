import { equipmentFixture } from './fixtures/equipment.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createCertificateRegistry } from '../server/certificate-registry.mjs';
import type { PilotCommand } from '../src/features/accreditations/domain/reviewWorkflow.ts';
import {
  equipmentApprovalBlockers,
  oneYearAfter,
} from '../src/features/accreditations/domain/equipmentApproval.ts';
import { validityIssue } from '../src/features/accreditations/domain/rules.ts';
import { validateDraft } from '../server/schema.mjs';
const actor = {
  subject: 'TEST-OWNER',
  name: 'REVISOR DE DEMOSTRACIÓN',
  email: 'qa@example.test',
  canReviewPilot: true,
  allowSelfReviewPilot: true,
  canAccreditEquipment: true,
};
const now = '2026-11-04T15:00:00.000Z';
function command(
  action: string,
  text = 'Se verificaron todos los requisitos y las evidencias del equipo',
) {
  return { id: crypto.randomUUID(), action, text } as PilotCommand;
}
test('operational certificates require full evidence and separate issuer permission, preserve immutable one-year approval', () => {
  const registry = createCertificateRegistry(':memory:');
  try {
    const record = equipmentFixture();
    const op = command('acreditar-equipo');
    assert.throws(
      () => registry.issue(record, op, { ...actor, canAccreditEquipment: false }, now),
      /autorizada/,
    );
    const absent = structuredClone(record);
    absent.evidence = [];
    assert.ok(equipmentApprovalBlockers(absent).some((s) => s.includes('Evidencia')));
    assert.throws(() => registry.issue(absent, op, actor, now), /Evidencia/);
    const changed = structuredClone(record);
    changed.data.model = 'CAMBIO NO PRESENTADO';
    assert.throws(() => registry.issue(changed, op, actor, now), /presentación/);
    const approved = registry.issue(record, op, actor, now);
    assert.equal(approved.status, 'Acreditado');
    assert.equal(approved.code, 'PEMP-2026-001');
    assert.equal(approved.validity.expiresAt, '2027-11-04T15:00:00.000Z');
    assert.equal(validityIssue(approved, '2026-11-04'), '');
    assert.match(validityIssue(approved, '2027-11-05'), /vencida/);
    validateDraft(approved);
    assert.deepEqual(registry.issue(approved, op, actor, now), approved);
    assert.throws(
      () => registry.issue(approved, command('acreditar-equipo'), actor, now),
      /ya tiene/,
    );
    const duplicate = equipmentFixture();
    duplicate.data = { ...record.data };
    duplicate.submittedSnapshots.at(-1).data = { ...record.data };
    const renewal = registry.issue(duplicate, command('acreditar-equipo'), actor, now);
    assert.equal(renewal.code, 'PEMP-2026-002');
    assert.equal(registry.get(record.id).record.code, 'PEMP-2026-001');
    const next = registry.issue(equipmentFixture(), command('acreditar-equipo'), actor, now);
    assert.equal(next.code, 'PEMP-2026-003');
    const document = registry.get(record.id);
    assert.ok(document.bytes.subarray(0, 5).equals(Buffer.from('%PDF-')));
    assert.match(document.sha256, /^[a-f0-9]{64}$/);
  } finally {
    registry.close();
  }
});
test('registry survives reopen and renderer failure rolls back code allocation; leap year expiry clamps to February', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tea-certificates-'));
  const path = join(dir, 'registry.sqlite');
  let db = createCertificateRegistry(path, () => {
    throw new Error('RENDER FAILED');
  });
  const record = equipmentFixture();
  const op = command('acreditar-equipo');
  assert.throws(() => db.issue(record, op, actor, now), /RENDER/);
  db.close();
  db = createCertificateRegistry(path);
  const approved = db.issue(record, op, actor, now);
  const bytes = db.get(record.id).bytes;
  db.close();
  db = createCertificateRegistry(path);
  assert.deepEqual(db.get(record.id).record, approved);
  assert.deepEqual(db.get(record.id).bytes, bytes);
  db.close();
  rmSync(dir, { recursive: true });
  assert.equal(oneYearAfter('2028-02-29T12:00:00.000Z'), '2029-02-28T12:00:00.000Z');
});

test('annual code uses Lima calendar, supports 1000 and allows an empty approval comment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tea-counter-'));
  const path = join(dir, 'registry.sqlite');
  let registry = createCertificateRegistry(path, () => Buffer.from('QA'));
  registry.close();
  const db = new DatabaseSync(path);
  db.prepare('INSERT INTO counters VALUES(?,?)').run('2026', 999);
  db.close();
  registry = createCertificateRegistry(path, () => Buffer.from('QA'));
  try {
    const first = registry.issue(
      equipmentFixture(),
      command('acreditar-equipo', ''),
      actor,
      '2027-01-01T02:00:00.000Z',
    );
    assert.equal(first.code, 'PEMP-2026-1000');
    assert.equal(first.reviews[0].comments, '');
    const next = registry.issue(
      equipmentFixture(),
      command('acreditar-equipo', ''),
      actor,
      '2027-01-01T05:00:00.000Z',
    );
    assert.equal(next.code, 'PEMP-2027-001');
  } finally {
    registry.close();
    rmSync(dir, { recursive: true });
  }
});

test('legacy physical identity rows remain immutable when another company accredits the same equipment years later', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tea-history-')),
    path = join(dir, 'registry.sqlite');
  let registry = createCertificateRegistry(path, () => Buffer.from('PDF ORIGINAL QA'));
  const first = equipmentFixture(),
    op = command('acreditar-equipo');
  const approved = registry.issue(first, op, actor, now),
    original = registry.get(first.id);
  registry.close();
  const db = new DatabaseSync(path);
  db.prepare('UPDATE certificates SET identity=? WHERE dossier=?').run(
    JSON.stringify([first.data.brand, first.data.model, first.data.serial]),
    first.id,
  );
  db.close();
  registry = createCertificateRegistry(path, () => Buffer.from('PDF NUEVO QA'));
  try {
    const next = equipmentFixture();
    next.data = { ...first.data, company: 'OTRA EMPRESA DE DEMOSTRACIÓN' };
    next.submittedSnapshots.at(-1).data = { ...next.data };
    const second = registry.issue(next, command('acreditar-equipo'), actor, '2029-01-01T15:00:00Z');
    assert.equal(second.code, 'PEMP-2029-001');
    assert.deepEqual(registry.get(first.id), original);
    assert.deepEqual(registry.issue(approved, op, actor, now), approved);
    assert.throws(() => registry.issue(next, command('acreditar-equipo'), actor, now), /ya tiene/);
  } finally {
    registry.close();
    rmSync(dir, { recursive: true });
  }
});

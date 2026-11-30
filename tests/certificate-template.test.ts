import test from 'node:test';
import assert from 'node:assert/strict';
import { pdfText } from './helpers/pdf-text.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { equipmentFixture } from './fixtures/equipment.ts';
import { approveEquipment } from '../src/features/accreditations/domain/equipmentApproval.ts';
import {
  certificatePdf,
  certificateVerification,
  certificateQr,
} from '../server/certificate-pdf.mjs';
import { createCertificateRegistry } from '../server/certificate-registry.mjs';
import { validityIssue } from '../src/features/accreditations/domain/rules.ts';
const approvedAt = '2026-11-04T15:00:00.000Z';
const now = Date.parse('2026-11-06T15:00:00.000Z');
const actor = {
  subject: 'TEST-OWNER',
  name: 'APROBADOR-PRIVADO-NO-PUBLICAR',
  email: 'qa@example.test',
  canAccreditEquipment: true,
};
const operation = () => ({
  id: crypto.randomUUID(),
  action: 'acreditar-equipo' as const,
  text: 'FUNDAMENTO-PRIVADO-NO-PUBLICAR',
});
function approved() {
  const record = equipmentFixture();
  record.data.serial = '0300284512';
  record.data.brand = 'JLG';
  record.data.model = '450AJ';
  record.submittedSnapshots!.at(-1)!.data = structuredClone(record.data);
  return approveEquipment(record, operation(), actor, 'TEA-EQ-2026-000184', approvedAt);
}
test('approved certificate is one-page A4 with live text and an illustration asset, without approver data or accrediting platform claims', () => {
  const record = approved();
  const pdf = certificatePdf(record, { now });
  const raw = pdf.toString('latin1');
  const text = pdfText(pdf);
  assert.equal([...raw.matchAll(/\/Type \/Page\b/g)].length, 1);
  assert.match(raw, /\/MediaBox \[0 0 595\.2\d+ 841\.8\d+\]/);
  assert.ok(raw.includes('/Subtype /Image'));
  assert.ok(text.includes('EQUIPO PEMP'));
  assert.ok(!text.includes('DOCUMENTO DE'));
  assert.ok(!text.includes('PENDIENTE'));
  assert.ok(!text.includes(record.documents.at(-1)!.verificationCode!));
  for (const expected of [
    'ACREDITADO',
    'SGSST-I-037',
    '0300284512',
    'JLG',
    '450AJ',
    'TEA-EQ-2026-000184',
    '04 NOV 2026',
    '04 NOV 2027',
  ])
    assert.ok(text.includes(expected), expected);
  for (const excluded of [
    actor.name,
    actor.email,
    'FUNDAMENTO-PRIVADO',
    'PORTAL',
    'Responsable',
    'Aprobado por',
  ])
    assert.ok(!text.includes(excluded), excluded);
  assert.deepEqual(certificatePdf(record, { now: now + 86400000 }), pdf);
  assert.equal(certificateVerification(record).status, 'identifier');
  assert.deepEqual(JSON.parse(certificateVerification(record).payload), {
    type: 'PEMP',
    accreditation: record.code,
    verification: record.documents.at(-1)!.verificationCode,
  });
  assert.equal(certificateVerification(record).code, record.documents.at(-1)!.verificationCode);
  const draft = pdfText(certificatePdf(record, { now, draft: true }));
  assert.ok(draft.includes('BORRADOR'));
  assert.ok(!draft.includes('ACREDITADO'));
});
test('official output rejects non-accredited states, expired or inconsistent validity, and never truncates oversized identification', () => {
  const record = approved();
  for (const status of [
    'Borrador',
    'Presentado',
    'En prevalidación',
    'Observado',
    'Subsanación presentada',
    'En revisión humana',
    'Rechazado',
    'Suspendido',
    'Vencido',
  ] as const)
    assert.throws(() => certificatePdf({ ...record, status }, { now }), /acreditados/);
  assert.throws(
    () => certificatePdf(record, { now: Date.parse(record.validity!.expiresAt!) }),
    /vigente|vigencia/,
  );
  assert.throws(
    () =>
      certificatePdf(
        { ...record, validity: { ...record.validity!, expiresAt: '2030-11-04T15:00:00.000Z' } },
        { now },
      ),
    /un año/,
  );
  const huge = structuredClone(record);
  huge.data.serial = 'X'.repeat(1500);
  assert.throws(() => certificatePdf(huge, { now }), /extenso/);
  const long = structuredClone(record);
  long.data.company = 'CONTRATISTA DE SERVICIOS INDUSTRIALES Y MANTENIMIENTO ESPECIALIZADO S.A.';
  assert.equal(
    [
      ...certificatePdf(long, { now })
        .toString('latin1')
        .matchAll(/\/Type \/Page\b/g),
    ].length,
    1,
  );
});
test('legacy PDFs receive a cached new template without overwriting original issuance bytes, code, approval or expiry', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tea-template-'));
  const path = join(directory, 'registry.sqlite');
  let registry = createCertificateRegistry(path);
  const record = equipmentFixture();
  const issued = registry.issue(record, operation(), actor, approvedAt);
  const original = registry.get(record.id).bytes;
  registry.close();
  const db = new DatabaseSync(path);
  db.prepare("UPDATE certificates SET template_version='legacy'").run();
  db.close();
  registry = createCertificateRegistry(path);
  try {
    const first = registry.document(record.id, now);
    const second = registry.document(record.id, now + 10000);
    assert.deepEqual(first.bytes, second.bytes);
    assert.deepEqual(first.record, issued);
    assert.deepEqual(registry.get(record.id).bytes, original);
    assert.throws(
      () => registry.document(record.id, Date.parse(issued.validity.expiresAt) + 1),
      /vigente|vigencia/,
    );
  } finally {
    registry.close();
    rmSync(directory, { recursive: true });
  }
});
test('validity uses Lima civil dates rather than rejecting an approval made after UTC midnight', () => {
  const record = approved();
  record.validity!.accreditedAt = '2026-11-07T02:00:00.000Z';
  assert.equal(validityIssue(record, '2026-11-06'), '');
});

test('QR identifies the actual document without personal data, credentials or a fictitious validation URL', () => {
  const record = approved();
  const qr = certificateQr(record);
  assert.deepEqual(JSON.parse(qr.payload), {
    type: 'PEMP',
    accreditation: record.code,
    verification: record.documents.at(-1)!.verificationCode,
  });
  for (const excluded of [
    actor.name,
    actor.email,
    record.data.identity,
    'localhost',
    'http',
    'token',
  ])
    assert.ok(!qr.payload.includes(excluded));
  assert.ok(qr.size >= 21 && qr.size <= 177);
  assert.equal(typeof qr.isDark(0, 0), 'boolean');
  const missing = structuredClone(record);
  missing.documents = [];
  assert.throws(() => certificateQr(missing), /código de verificación/);
});

test('legacy issued certificates retain historical numeric precision while new submissions use one decimal', () => {
  const record = approved();
  record.data.height = '15.75';
  record.submittedSnapshots!.at(-1)!.data.height = '15.75';
  assert.doesNotThrow(() => certificatePdf(record, { now }));
  const current = { ...record, code: 'PEMP-2026-001' };
  assert.throws(() => certificatePdf(current, { now }), /solo está disponible/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { jsPDF } from 'jspdf';
import { inspectEvidence, prepareDeterministicEvidence } from '../server/altina-evidence.mjs';
import { altinaEvaluators } from '../src/features/accreditations/domain/altinaEvaluators.ts';
import {
  extractIdentity,
  extractDates,
  isoDate,
  compareExtracted,
  deterministicRequirementResult,
} from '../src/features/accreditations/domain/deterministicEvidence.ts';
import { textPdf, photoJpeg, photoPng } from './fixtures/evidence.mjs';
function fixture(
  bytes = textPdf(),
  {
    slotId = 'certificate',
    requirementId = 'PEMP-EQ-II-01',
    mimeType = 'application/pdf',
    filename = 'prueba.pdf',
    version = 1,
  } = {},
) {
  const evidence = {
    expedienteId: crypto.randomUUID(),
    requisitoId: requirementId,
    slotId,
    archivoId: crypto.randomUUID(),
    filename,
    mimeType,
    size: bytes.length,
    uploadedAt: new Date().toISOString(),
    uploadedBy: 'TEST',
    version,
    archived: false,
    externalFileId: 'TEST-FILE',
    storageProvider: 'google-drive',
  };
  const snapshot = {
    expedienteId: evidence.expedienteId,
    id: crypto.randomUUID(),
    version: 1,
    data: { brand: 'JLG', model: '450AJ', serial: '0300284512' },
    responses: { [requirementId]: { answer: 'Cumple', justification: '', extra: '' } },
    evidence: [evidence],
  };
  const readEvidence = async (id) => {
    assert.equal(id, evidence.archivoId);
    return bytes;
  };
  return { evidence, snapshot, readEvidence };
}
const signals = (check) => check.signals.map((s) => s.code);
test('deterministic file: nonexistent evidence requires correction, not a provider or network guess', async () => {
  const input = fixture();
  input.readEvidence = async () => {
    throw Object.assign(new Error('not found'), { status: 404 });
  };
  const { check } = await inspectEvidence(input);
  assert.equal(check.fileExists, false);
  assert.equal(check.blockingOutcome, 'Subsanación requerida');
  assert.ok(signals(check).includes('FILE_NOT_FOUND'));
});
test('deterministic file: Google/network failure propagates as technical error, never FILE_NOT_FOUND', async () => {
  const input = fixture();
  input.readEvidence = async () => {
    throw Object.assign(new Error('network'), { status: 502 });
  };
  await assert.rejects(inspectEvidence(input), /network/);
});
test('deterministic PDF: valid bytes, SHA-256, pages and accessible text are independently verified', async () => {
  const bytes = textPdf(['Marca: JLG', 'Modelo: 450AJ', 'Numero de serie: 0300284512']);
  const { check, text } = await inspectEvidence(fixture(bytes));
  assert.equal(check.fileExists, true);
  assert.equal(check.fileReadable, true);
  assert.equal(check.integrity, 'verified');
  assert.equal(check.mimeValid, true);
  assert.equal(check.extensionValid, true);
  assert.equal(check.pageCount, 1);
  assert.equal(check.textLayerAvailable, true);
  assert.equal(check.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.match(text, /0300284512/);
  assert.equal(check.requiresAI, true);
});
test('deterministic PDF: signature alone cannot make a corrupt PDF readable', async () => {
  const { check } = await inspectEvidence(fixture(Buffer.from('%PDF-1.7\nTRUNCATED')));
  assert.equal(check.fileReadable, false);
  assert.equal(check.integrity, 'invalid');
  assert.equal(check.blockingOutcome, 'Subsanación requerida');
  assert.ok(signals(check).includes('PDF_UNREADABLE'));
});
test('deterministic PDF: image-only PDF reports no text layer and reserves interpretation, without OCR', async () => {
  const pdf = new jsPDF();
  pdf.addImage(photoPng(), 'PNG', 10, 10, 20, 20);
  const { check, text } = await inspectEvidence(fixture(Buffer.from(pdf.output('arraybuffer'))));
  assert.equal(check.pageCount, 1);
  assert.equal(check.fileReadable, true);
  assert.equal(check.textLayerAvailable, false);
  assert.equal(text.trim(), '');
  assert.equal(check.requiresAI, true);
  assert.equal(check.blockingOutcome, undefined);
  assert.ok(signals(check).includes('TEXT_LAYER_NOT_AVAILABLE'));
});
test('deterministic PDF: protected document is distinguished from a corrupt document', async () => {
  const bytes = textPdf(['PROTECTED'], {
    encryption: {
      userPassword: 'TEST-PASSWORD',
      ownerPassword: 'TEST-OWNER',
      userPermissions: ['printing'],
    },
  });
  const { check } = await inspectEvidence(fixture(bytes));
  assert.equal(check.pdfProtected, true);
  assert.ok(signals(check).includes('PDF_PROTECTED'));
  assert.equal(check.integrity, 'unverified');
  assert.equal(check.blockingOutcome, 'Subsanación requerida');
});
test('deterministic PDF: page count and processing limits are explicit, never silently truncated', async () => {
  const pdf = new jsPDF();
  for (let i = 1; i < 201; i++) pdf.addPage();
  const { check } = await inspectEvidence(fixture(Buffer.from(pdf.output('arraybuffer'))));
  assert.equal(check.pageCount, 201);
  assert.ok(signals(check).includes('PDF_RESOURCE_LIMIT'));
  assert.equal(check.blockingOutcome, 'Información insuficiente');
});
for (const [name, bytes, metadata, code] of [
  ['empty', Buffer.alloc(0), {}, 'FILE_EMPTY'],
  ['size mismatch', textPdf(), { size: 3 }, 'FILE_SIZE_INVALID'],
  ['wrong extension', textPdf(), { filename: 'archivo.jpg' }, 'FILE_FORMAT_INVALID'],
  ['wrong MIME', textPdf(), { mimeType: 'image/jpeg' }, 'FILE_FORMAT_INVALID'],
  ['unsupported bytes', Buffer.from('not a file'), {}, 'FILE_FORMAT_INVALID'],
])
  test(`deterministic file: ${name} blocks interpretation`, async () => {
    const input = fixture(bytes);
    Object.assign(input.evidence, metadata);
    const { check } = await inspectEvidence(input);
    assert.ok(signals(check).includes(code));
    assert.equal(check.requiresAI, false);
    assert.equal(check.blockingOutcome, 'Subsanación requerida');
  });
for (const [name, bytes, mimeType, filename] of [
  ['PNG', photoPng(), 'image/png', 'photo.png'],
  ['JPEG', photoJpeg(), 'image/jpeg', 'photo.jpg'],
]) {
  test(`deterministic photo ${name}: validates pixels and dimensions, never recognizes a door or manual`, async () => {
    const { check } = await inspectEvidence(
      fixture(bytes, { slotId: 'door', requirementId: 'PEMP-EQ-II-06', mimeType, filename }),
    );
    assert.equal(check.fileReadable, true);
    assert.equal(check.integrity, 'verified');
    assert.equal(check.imageWidth, 2);
    assert.equal(check.imageHeight, 2);
    assert.equal(check.requiresAI, true);
    assert.equal(check.identity, undefined);
    assert.equal(check.showsDoor, undefined);
    assert.equal(check.showsManualOnEquipment, undefined);
  });
  test(`deterministic photo ${name}: corrupt image is blocked even with the expected signature`, async () => {
    const { check } = await inspectEvidence(
      fixture(bytes.subarray(0, bytes.length - 8), { mimeType, filename }),
    );
    assert.equal(check.fileReadable, false);
    assert.equal(check.integrity, 'invalid');
    assert.ok(signals(check).includes('IMAGE_CORRUPT'));
  });
}
test('deterministic PNG: invalid CRC and huge declared dimensions fail local validation', async () => {
  const corrupt = photoPng();
  corrupt[29] ^= 1;
  assert.ok(
    signals(
      (await inspectEvidence(fixture(corrupt, { mimeType: 'image/png', filename: 'bad.png' })))
        .check,
    ).includes('IMAGE_CORRUPT'),
  );
  const huge = photoPng();
  huge.writeUInt32BE(100000, 16);
  const { check } = await inspectEvidence(
    fixture(huge, { mimeType: 'image/png', filename: 'huge.png' }),
  );
  assert.ok(signals(check).includes('IMAGE_RESOURCE_LIMIT'));
  assert.equal(check.integrity, 'unverified');
});
for (const key of ['expedienteId', 'requisitoId', 'slotId', 'version'])
  test(`deterministic association: wrong ${key} is rejected before reading bytes`, async () => {
    const input = fixture();
    input.evidence = { ...input.evidence, [key]: key === 'version' ? 2 : 'FOREIGN' };
    let read = false;
    input.readEvidence = async () => {
      read = true;
      return Buffer.alloc(0);
    };
    const { check } = await inspectEvidence(input);
    assert.equal(check.associationValid, false);
    assert.equal(read, false);
    assert.ok(signals(check).includes('EVIDENCE_CONTEXT_INVALID'));
  });
test('deterministic identity: exact serial keeps leading zeroes, hyphens, O versus 0 and meaningful characters', () => {
  const fields = extractIdentity('Marca: jlg\nModelo: 450AJ\nNúmero de serie: 000-ÁBO-01');
  assert.equal(fields.serial.value, '000-ÁBO-01');
  assert.equal(fields.brand.value, 'JLG');
  assert.equal(fields.model.value, '450AJ');
  const input = fixture();
  input.snapshot.data.serial = '000-ÁB0-01';
  const check = {
    evidenceId: 'TEST',
    slotId: 'certificate',
    identity: fields,
    signals: [],
    requiresAI: true,
  };
  compareExtracted(check, altinaEvaluators[0], input.snapshot, '2026-11-07');
  assert.equal(check.comparisons.serial, 'MISMATCH');
  assert.equal(check.blockingOutcome, 'Subsanación requerida');
});
test('deterministic identity: unrelated numbers, conflicting labels and an unlabelled expected value cannot establish a match', () => {
  assert.equal(extractIdentity('Factura: 0300284512\n0300284512').serial.status, 'not_identified');
  const ambiguous = extractIdentity('Serie: 0300284512\nSerie: 0300284518');
  assert.equal(ambiguous.serial.status, 'ambiguous');
  assert.equal(ambiguous.serial.value, undefined);
});
for (const serial of ['0300284512', '0300284518'])
  test(`deterministic certificate: extracted serial ${serial} compares without a provider`, async () => {
    const input = fixture(textPdf(['Marca: JLG', 'Modelo: 450AJ', `Serie: ${serial}`]));
    const report = await prepareDeterministicEvidence(
      input.snapshot,
      altinaEvaluators,
      input.readEvidence,
    );
    const check = report.checks[0];
    assert.equal(check.identity.serial.value, serial);
    assert.equal(check.comparisons.brand, 'MATCH');
    assert.equal(check.comparisons.model, 'MATCH');
    assert.equal(check.comparisons.serial, serial === '0300284512' ? 'MATCH' : 'MISMATCH');
    const result = deterministicRequirementResult(altinaEvaluators[0], report.checks);
    if (serial === '0300284518') {
      assert.equal(result.outcome, 'Subsanación requerida');
      assert.equal(result.requiresAI, false);
    } else {
      assert.equal(result, undefined);
      assert.equal(check.requiresAI, true);
    }
  });
test('deterministic dates: recognizable labelled dates are extracted, ambiguous roles and day/month order are never invented', () => {
  const dates = extractDates(
    'Fecha de emisión: 2026-01-10\nFecha de vencimiento: 31 de diciembre de 2027',
  );
  assert.equal(dates.issuedOn.value, '2026-01-10');
  assert.equal(dates.expiresOn.value, '2027-12-31');
  assert.equal(isoDate('31/12/2027'), '2027-12-31');
  assert.equal(isoDate('03/04/2027'), undefined);
  assert.equal(isoDate('2026-02-30'), undefined);
  const many = extractDates('2026-01-10 2027-12-31');
  assert.equal(many.issuedOn.status, 'not_identified');
  assert.equal(many.expiresOn.status, 'not_identified');
  assert.equal(many.unassigned.length, 2);
  assert.equal(
    extractDates('Vencimiento: 2027-12-31\nVencimiento: 2028-12-31').expiresOn.status,
    'ambiguous',
  );
});
test('deterministic expiry: an unequivocally expired document short-circuits, an ambiguous date reserves interpretation', async () => {
  const input = fixture(
    textPdf(['Marca: JLG', 'Modelo: 450AJ', 'Serie: 0300284512', 'Vencimiento: 2020-01-01']),
  );
  const report = await prepareDeterministicEvidence(
    input.snapshot,
    altinaEvaluators,
    input.readEvidence,
  );
  assert.equal(
    deterministicRequirementResult(altinaEvaluators[0], report.checks).outcome,
    'Subsanación requerida',
  );
  assert.ok(signals(report.checks[0]).includes('DOCUMENT_DATE_INVALID'));
  const ambiguous = fixture(textPdf(['Fecha de emisión: 03/04/2026', '2027-02-01 2028-03-01']));
  const other = await prepareDeterministicEvidence(
    ambiguous.snapshot,
    altinaEvaluators,
    ambiguous.readEvidence,
  );
  assert.equal(other.checks[0].requiresAI, true);
  assert.ok(signals(other.checks[0]).includes('AMBIGUOUS_DATES'));
});
test('deterministic duplicate: SHA-256 detects reuse across slots, never rejects automatically or duplicates a read', async () => {
  const bytes = textPdf(['Manual de operación', 'Marca: JLG', 'Modelo: 450AJ']);
  const input = fixture(bytes);
  const second = {
    ...input.evidence,
    archivoId: crypto.randomUUID(),
    requisitoId: 'PEMP-EQ-II-02',
    slotId: 'manual',
  };
  input.snapshot.evidence.push(second);
  const reads = [];
  const report = await prepareDeterministicEvidence(
    input.snapshot,
    altinaEvaluators,
    async (id) => {
      reads.push(id);
      return bytes;
    },
  );
  assert.equal(reads.length, 2);
  assert.equal(new Set(reads).size, 2);
  for (const check of report.checks) {
    assert.equal(check.duplicateEvidence.length, 1);
    assert.ok(signals(check).includes('DUPLICATE_EVIDENCE'));
    assert.equal(check.blockingOutcome, undefined);
    assert.equal(check.requiresAI, check.slotId !== 'manual');
  }
});
test('deterministic manual: explicit title and exact identity resolve correspondence only, never equipment accreditation', async () => {
  const input = fixture(
    textPdf(['Manual de operación', 'Equipo: Brazo articulado', 'Marca: JLG', 'Modelo: 450AJ']),
    { slotId: 'manual', requirementId: 'PEMP-EQ-II-02' },
  );
  const report = await prepareDeterministicEvidence(
    input.snapshot,
    altinaEvaluators,
    input.readEvidence,
  );
  const check = report.checks[0];
  assert.equal(check.comparisons.brand, 'MATCH');
  assert.equal(check.comparisons.model, 'MATCH');
  assert.equal(check.equipmentDesignation.value, 'BRAZO ARTICULADO');
  assert.ok(check.documentTitles.includes('Manual de operación'));
  assert.ok(check.documentIndicators.includes('manual'));
  assert.equal(check.requiresAI, false);
  assert.equal(deterministicRequirementResult(altinaEvaluators[1], report.checks), undefined);
  assert.equal(report.assessments[0].matchesDocumentType, true);
  assert.equal(report.assessments[0].legible, true);
  assert.equal(report.assessments[0].analyzed, false);
  assert.equal(JSON.stringify(check).includes('"text":'), false);
});
test('deterministic slot format: manual PDF cannot be replaced by a valid image', async () => {
  const input = fixture(photoPng(), {
    slotId: 'manual',
    requirementId: 'PEMP-EQ-II-02',
    mimeType: 'image/png',
    filename: 'photo.png',
  });
  const report = await prepareDeterministicEvidence(
    input.snapshot,
    altinaEvaluators,
    input.readEvidence,
  );
  assert.ok(signals(report.checks[0]).includes('FILE_FORMAT_INVALID'));
  assert.equal(report.checks[0].blockingOutcome, 'Subsanación requerida');
});

test('deterministic serial: a list or an annotation is ambiguous, never a false objective mismatch', () => {
  for (const value of [
    'ABC123 / XYZ999',
    'ABC123 o XYZ999',
    'ABC123, XYZ999',
    'ABC123 (referencial)',
  ]) {
    const field = extractIdentity(`Serie: ${value}`).serial;
    assert.equal(field.status, 'ambiguous');
    assert.equal(field.value, undefined);
  }
  assert.equal(extractIdentity('Serie: 000-ABC/123').serial.value, '000-ABC/123');
});

test('deterministic extraction: an empty label never borrows the next field or a different date role', () => {
  assert.equal(extractIdentity('Serie:\nMarca: JLG').serial.status, 'not_identified');
  assert.equal(extractIdentity('Serie: Marca: JLG').serial.status, 'ambiguous');
  const dates = extractDates('Emisión:\nVencimiento: 2027-01-01');
  assert.equal(dates.issuedOn.status, 'not_identified');
  assert.equal(dates.expiresOn.value, '2027-01-01');
});

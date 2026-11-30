import test from 'node:test';
import assert from 'node:assert/strict';
import {
  altinaEvaluators,
  evaluatorEvidence,
} from '../src/features/accreditations/domain/altinaEvaluators.ts';
import {
  extractIdentity,
  extractDates,
} from '../src/features/accreditations/domain/deterministicEvidence.ts';
import {
  certificateValidity,
  serialWithinRange,
} from '../src/features/accreditations/domain/certificateRules.ts';
import { assessAltinaEvidence } from '../src/features/accreditations/domain/altinaAssessment.ts';
import { equipmentFixture } from './fixtures/equipment.ts';
import { prepareDeterministicEvidence } from '../server/altina-evidence.mjs';
import { firstManualPages } from '../server/altina-manual.mjs';
import { OpenAIAltinaProvider } from '../server/altina-openai.mjs';
import { jsPDF } from 'jspdf';
import { PDFDocument } from 'pdf-lib';
import { textPdf } from './fixtures/evidence.mjs';
import { manualPdf } from './fixtures/manual.mjs';
import { openAIExtraction, openAIResponse, jsonResponse } from './fixtures/openai.mjs';
const today = '2026-11-07';
function snapshot() {
  const s = equipmentFixture().submittedSnapshots[0];
  Object.assign(s.data, {
    brand: 'JLG',
    model: '600S',
    serial: '0300076412',
    capacity: '453.5',
    capacityUnit: 'kg',
    height: '18.3',
    heightUnit: 'm',
  });
  return s;
}
const facts = () => ({
  evidenceId: 'E',
  analyzed: true,
  legible: true,
  matchesDocumentType: true,
  brand: 'JLG',
  models: ['600S'],
  serial: '0300076412',
  issuedOn: '2026-10-01',
});
test('real regression: Modelo: 600S SERIE NO: 300076412 never becomes model "600S SERIE NO..."', () => {
  const identity = extractIdentity('Modelo: 600S SERIE NO: 300076412');
  assert.equal(identity.model.value, '600S');
  assert.equal(identity.serial.value, '300076412');
  assert.notEqual(identity.serial.value, '0300076412'); // Leading zeroes are not silently repaired.
  assert.equal(extractIdentity('Modelo:  600S\tSerie No.: 0300076412').model.value, '600S');
});
test('inspection role has priority over emission; recommendations never become expiry', () => {
  const d = extractDates(
    'Fecha de inspección: 2025-10-01\nFecha de emisión: 2026-10-01\nSe recomienda inspeccionar nuevamente el 2027-12-31',
  );
  assert.equal(d.inspectedOn.value, '2025-10-01');
  assert.equal(d.issuedOn.value, '2026-10-01');
  assert.equal(d.expiresOn.status, 'not_identified');
  assert.equal(
    certificateValidity({ inspectedOn: d.inspectedOn.value, issuedOn: d.issuedOn.value }, today)
      .state,
    'EXPIRED',
  );
  assert.equal(certificateValidity({ issuedOn: '2026-10-01' }, today).state, 'VALID');
  assert.equal(certificateValidity({ inspectedOn: '2025-11-07' }, today).state, 'VALID');
  assert.equal(certificateValidity({ inspectedOn: '2025-11-06' }, today).state, 'EXPIRED');
  assert.equal(certificateValidity({ inspectedOn: '2024-02-29' }, '2025-02-28').state, 'VALID');
  assert.equal(certificateValidity({ inspectedOn: '2024-02-29' }, '2025-03-01').state, 'EXPIRED');
  assert.equal(
    certificateValidity({ inspectionDateAmbiguous: true, issuedOn: '2026-10-01' }, today).state,
    'UNKNOWN',
  );
});
test('II.1 serial is primary; complementary contradiction is observed, absent secondary fields do not reject', () => {
  const s = snapshot(),
    a = facts();
  assert.equal(assessAltinaEvidence('certificate', a, s, today).outcome, 'Prevalidación conforme');
  a.serial = 'DIFFERENT';
  assert.equal(assessAltinaEvidence('certificate', a, s, today).outcome, 'Subsanación requerida');
  a.serial = s.data.serial;
  a.models = ['660SJ'];
  assert.equal(
    assessAltinaEvidence('certificate', a, s, today).outcome,
    'Prevalidación con observaciones',
  );
  a.models = ['600S'];
  a.quantities = { capacity: { value: '1000', unit: 'lb' }, height: { value: '60', unit: 'ft' } };
  assert.equal(assessAltinaEvidence('certificate', a, s, today).outcome, 'Prevalidación conforme');
  a.quantities.capacity.value = '800';
  assert.equal(
    assessAltinaEvidence('certificate', a, s, today).outcome,
    'Prevalidación con observaciones',
  );
  const evaluator = altinaEvaluators[0],
    e = evaluatorEvidence(evaluator, s);
  const result = evaluator.evaluate(
    s,
    e,
    e.map((x) => ({ ...facts(), evidenceId: x.archivoId })),
    today,
  );
  assert.equal(result.technicalChecks.height, 'NO DISPONIBLE EN EL CERTIFICADO');
});
test('II.2 explicit model list includes a model exactly; serial ranges are inclusive and absence is not a penalty', async () => {
  const s = snapshot(),
    e = s.evidence.find((x) => x.slotId === 'manual'),
    bytes = await manualPdf([
      'Manual del fabricante\nMarca: JLG\nModel 600S / 660SJ\nSerial range: 0300076000 to 0300076999',
    ]);
  const report = await prepareDeterministicEvidence(
    { ...s, expedienteId: e.expedienteId, evidence: [e] },
    altinaEvaluators,
    async () => bytes,
    new AbortController().signal,
  );
  // Match the byte metadata as the real reader requires exact size and MIME.
  e.size = bytes.length;
  const actual = await prepareDeterministicEvidence(
    { ...s, expedienteId: e.expedienteId, evidence: [e] },
    altinaEvaluators,
    async () => bytes,
    new AbortController().signal,
  );
  assert.equal(actual.checks[0].requiresAI, false);
  assert.deepEqual(actual.assessments[0].models, ['600S', '660SJ']);
  assert.equal(
    serialWithinRange('0300076000', { start: '0300076000', end: '0300076999' }),
    'MATCH',
  );
  assert.equal(
    serialWithinRange('0300077000', { start: '0300076000', end: '0300076999' }),
    'MISMATCH',
  );
  assert.equal(serialWithinRange('0300076412'), 'NOT_AVAILABLE');
  assert.equal(
    serialWithinRange('300076412', { start: '0300076000', end: '0300076999' }),
    'UNKNOWN',
  );
  assert.equal(report.checks[0].blockingOutcome, 'Subsanación requerida');
});
test('II.2 physical manual: imperfect-but-identifiable is sufficient; unclear location is insufficient; clearly absent requires correction', () => {
  const s = snapshot(),
    a = { ...facts(), showsPhysicalManual: true, showsManualOnEquipment: true };
  assert.equal(assessAltinaEvidence('manual-photo', a, s, today).outcome, 'Prevalidación conforme');
  a.showsManualOnEquipment = null;
  let r = assessAltinaEvidence('manual-photo', a, s, today);
  assert.equal(r.outcome, 'Información insuficiente');
  assert.equal(r.findings.length, 1);
  assert.ok(r.action);
  a.showsPhysicalManual = false;
  r = assessAltinaEvidence('manual-photo', a, s, today);
  assert.equal(r.outcome, 'Subsanación requerida');
  assert.equal(r.findings.length, 1);
});
test('II.6 only visible access matters; a bar is enough, uncertain access is not a missing door', () => {
  const s = snapshot(),
    a = { ...facts(), showsPempBasket: true, showsAccess: true, showsDoor: true };
  assert.equal(assessAltinaEvidence('door', a, s, today).outcome, 'Prevalidación conforme');
  a.showsDoor = false;
  assert.equal(assessAltinaEvidence('door', a, s, today).outcome, 'Subsanación requerida');
  a.showsAccess = null;
  assert.equal(assessAltinaEvidence('door', a, s, today).outcome, 'Información insuficiente');
  a.showsAccess = true;
  a.showsDoor = null;
  assert.equal(assessAltinaEvidence('door', a, s, today).outcome, 'Información insuficiente');
  assert.ok(!JSON.stringify(assessAltinaEvidence('door', a, s, today)).includes('automático'));
});
test('II.2 encrypted-but-readable 382-page PDF prepares exactly two pages without scanning full text or calling OpenAI', async () => {
  const pdf = new jsPDF({
    encryption: { userPassword: '', ownerPassword: 'OWNER-TEST', userPermissions: ['printing'] },
  });
  pdf.text('Manual del fabricante JLG 600S', 20, 20);
  for (let i = 1; i < 382; i++) {
    pdf.addPage();
    pdf.text(`Pagina ${i + 1}`, 20, 20);
  }
  const bytes = Buffer.from(pdf.output('arraybuffer')),
    before = Buffer.from(bytes);
  const preview = await firstManualPages(bytes, new AbortController().signal);
  assert.equal(preview.scope.condition, 'ENCRYPTED_BUT_READABLE');
  assert.equal(preview.scope.method, 'unpdf-render');
  assert.deepEqual(preview.scope.pages, [1, 2]);
  assert.equal(preview.scope.sourcePageCount, 382);
  assert.deepEqual(bytes, before);
  assert.equal((await PDFDocument.load(preview.bytes)).getPageCount(), 2);
});
test('II.2 actual password, corrupt structure and preparation failure have technical diagnostics, no content verdict or HTTP', async () => {
  const pdf = new jsPDF({
    encryption: {
      userPassword: 'SECRET-TEST',
      ownerPassword: 'OWNER-TEST',
      userPermissions: ['printing'],
    },
  });
  pdf.text('Private test', 20, 20);
  await assert.rejects(firstManualPages(Buffer.from(pdf.output('arraybuffer'))), {
    code: 'PASSWORD_REQUIRED',
  });
  await assert.rejects(firstManualPages(Buffer.from('%PDF-1.7\nINVALID')), {
    code: 'INVALID_PDF_STRUCTURE',
  });
  let calls = 0;
  const preparations = [],
    provider = new OpenAIAltinaProvider({
      apiKey: 'TEST',
      transport: async () => {
        calls++;
        return jsonResponse(openAIResponse(openAIExtraction('manual')));
      },
    });
  await assert.rejects(
    provider.inspect(
      {
        evaluator: altinaEvaluators[1],
        evidence: [{ archivoId: 'E', slotId: 'manual', mimeType: 'application/pdf', version: 1 }],
        readEvidence: async () => Buffer.from('%PDF-1.7\nINVALID'),
        onPreparation: async (p) => preparations.push(p),
      },
      new AbortController().signal,
    ),
    { code: 'OPENAI_MANUAL_PREPARATION' },
  );
  assert.equal(calls, 0);
  assert.equal(preparations[0].errorCode, 'INVALID_PDF_STRUCTURE');
  assert.equal(preparations[0].state, 'failed');
});
test('II.1 fully resolved text with equal normalized model and valid inspection needs no AI', async () => {
  const s = snapshot(),
    e = s.evidence.find((x) => x.slotId === 'certificate'),
    bytes = textPdf([
      'Certificado de operatividad',
      'Marca: JLG',
      'Modelo: 600S SERIE NO: 0300076412',
      'Fecha de inspección: 2026-10-01',
    ]);
  e.size = bytes.length;
  const report = await prepareDeterministicEvidence(
    { ...s, expedienteId: e.expedienteId, evidence: [e] },
    altinaEvaluators,
    async () => bytes,
    new AbortController().signal,
  );
  assert.equal(report.checks[0].comparisons.model, 'MATCH');
  assert.equal(report.checks[0].comparisons.serial, 'MATCH');
  assert.equal(report.checks[0].requiresAI, false);
  assert.equal(report.checks[0].blockingOutcome, undefined);
});

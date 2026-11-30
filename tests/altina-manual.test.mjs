import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFName } from 'pdf-lib';
import { getDocumentProxy } from 'unpdf';
import { firstManualPages } from '../server/altina-manual.mjs';
import { prepareDeterministicEvidence } from '../server/altina-evidence.mjs';
import { OpenAIAltinaProvider, validInterpretations } from '../server/altina-openai.mjs';
import { persistenceRoute } from '../server/persistence-api.mjs';
import { validateDraft } from '../server/schema.mjs';
import { fileError, evidenceFileLimit } from '../src/features/accreditations/domain/rules.ts';
import { altinaEvaluators } from '../src/features/accreditations/domain/altinaEvaluators.ts';
import { createMemoryInfrastructure } from '../src/features/accreditations/services/memory.ts';
import { createAccreditationService } from '../src/features/accreditations/services/application.ts';
import { equipmentFixture } from './fixtures/equipment.ts';
import { manualPdf } from './fixtures/manual.mjs';
import { openAIExtraction, openAIResponse, jsonResponse, unknown } from './fixtures/openai.mjs';
import { photoJpeg } from './fixtures/evidence.mjs';

const mb = 1024 * 1024;
function fixture(bytes, slotId = 'manual') {
  const image = slotId === 'manual-photo';
  const evidence = {
    expedienteId: crypto.randomUUID(),
    requisitoId: 'PEMP-EQ-II-02',
    slotId,
    archivoId: crypto.randomUUID(),
    filename: image ? 'photo.jpg' : 'manual.pdf',
    mimeType: image ? 'image/jpeg' : 'application/pdf',
    size: bytes.length,
    externalFileId: 'TEST-FILE',
    version: 1,
    archived: false,
  };
  const snapshot = {
    expedienteId: evidence.expedienteId,
    version: 1,
    data: { brand: 'JLG', model: '450AJ' },
    responses: { 'PEMP-EQ-II-02': { answer: 'Cumple' } },
    evidence: [evidence],
  };
  return { snapshot, evidence, readEvidence: async () => bytes };
}
async function inspectManual(bytes, slot) {
  const input = fixture(bytes, slot);
  return {
    ...input,
    ...(await prepareDeterministicEvidence(
      input.snapshot,
      altinaEvaluators,
      input.readEvidence,
      new AbortController().signal,
    )),
  };
}
test('II.2 size policy: 50 MB PDF only in manual slot; all photos, II.1, II.6 and operators remain 10 MB', () => {
  const file = { name: 'manual.pdf', type: 'application/pdf', size: 50 * mb };
  const context = { requirementId: 'PEMP-EQ-II-02', slotId: 'manual' };
  assert.equal(fileError(file, 'pdf', context), '');
  assert.match(fileError({ ...file, size: 50 * mb + 1 }, 'pdf', context), /50 MB/);
  for (const pair of [
    ['PEMP-EQ-II-02', 'manual-photo'],
    ['PEMP-EQ-II-01', 'certificate'],
    ['PEMP-EQ-II-06', 'door'],
    ['PEMP-OP-II-02', 'manual'],
    ['OTHER', 'manual'],
  ]) {
    assert.equal(evidenceFileLimit(...pair), 10 * mb);
    assert.match(
      fileError({ ...file, size: 10 * mb + 1 }, undefined, {
        requirementId: pair[0],
        slotId: pair[1],
      }),
      /10 MB/,
    );
  }
  assert.match(
    fileError({ name: 'photo.jpg', type: 'image/jpeg', size: 11 * mb }, undefined, context),
    /PDF/,
  );
  assert.match(fileError(file), /10 MB/);
});
test('II.2 client application and storage accept an 11 MB manual but reject an oversized certificate', async () => {
  const infra = createMemoryInfrastructure(),
    app = createAccreditationService(infra);
  const record = app.createDraft('pemp-equipment');
  const file = new File([new Uint8Array(11 * mb)], 'manual.pdf', { type: 'application/pdf' });
  app.updateResponse(record.id, 'PEMP-EQ-II-02', {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  app.updateResponse(record.id, 'PEMP-EQ-II-01', {
    answer: 'Cumple',
    justification: '',
    extra: '',
  });
  try {
    await app.attachEvidence(record.id, 'PEMP-EQ-II-02', 'manual', file);
    assert.equal(infra.store.get(record.id).evidence[0].size, 11 * mb);
    await assert.rejects(
      app.attachEvidence(record.id, 'PEMP-EQ-II-01', 'certificate', file),
      /10 MB/,
    );
  } finally {
    infra.dispose();
  }
});
test('II.2 server schema accepts exactly 50 MB metadata for manual and rejects other slots above 10 MB', () => {
  const record = equipmentFixture();
  const manual = record.evidence.find(
    (e) => e.requisitoId === 'PEMP-EQ-II-02' && e.slotId === 'manual',
  );
  manual.size = 50 * mb;
  assert.doesNotThrow(() => validateDraft(record));
  manual.size++;
  assert.throws(() => validateDraft(record));
  manual.size = 50 * mb;
  record.evidence.find((e) => e.slotId === 'manual-photo').size = 10 * mb + 1;
  assert.throws(() => validateDraft(record));
});
test('II.2 multipart route accepts large manual with existing CSRF and rejects large photo before uploading', async () => {
  let uploads = 0;
  async function request(slotId) {
    const form = new FormData();
    const evidence = { archivoId: 'E', requisitoId: 'PEMP-EQ-II-02', slotId };
    form.set('record', JSON.stringify({ evidence: [evidence] }));
    form.set('evidenceId', 'E');
    form.set(
      'file',
      new File([new Uint8Array(11 * mb)], slotId === 'manual' ? 'manual.pdf' : 'photo.jpg', {
        type: slotId === 'manual' ? 'application/pdf' : 'image/jpeg',
      }),
    );
    const request = new Request('http://localhost:3000', { method: 'POST', body: form });
    const req = Readable.from([Buffer.from(await request.arrayBuffer())]);
    req.method = 'POST';
    req.headers = {
      origin: 'http://localhost:5173',
      'x-tea-csrf': 'CSRF',
      'content-type': request.headers.get('content-type'),
    };
    return persistenceRoute({
      req,
      res: { writeHead() {}, end() {} },
      url: new URL('http://localhost:3000/api/persistence/upload'),
      session: { tokens: {}, csrf: 'CSRF' },
      config: { origin: 'http://localhost:3000', portalOrigin: 'http://localhost:5173' },
      google: { canWrite: () => true },
      repository: {
        upload: async (_s, _r, _e, file) => {
          uploads++;
          assert.equal(file.size, 11 * mb);
          return {};
        },
      },
    });
  }
  assert.equal(await request('manual'), true);
  await assert.rejects(request('manual-photo'), /10 MB/);
  assert.equal(uploads, 1);
});
test('II.2 unambiguous labeled manual yields deterministic MATCH with verified document type', async () => {
  const f = await inspectManual(await manualPdf());
  const c = f.checks[0],
    a = f.assessments[0];
  assert.equal(c.comparisons.brand, 'MATCH');
  assert.equal(c.comparisons.model, 'MATCH');
  assert.equal(c.requiresAI, false);
  assert.deepEqual(c.manualResolution, {
    version: 'manual-text-2',
    method: 'deterministic',
    documentType: 'manufacturer_manual',
  });
  assert.equal(a.legible, true);
  assert.equal(a.matchesDocumentType, true);
  assert.equal(a.analyzed, false);
});
test('II.2 English manufacturer manual title and exact labeled identity also resolve without AI', async () => {
  const f = await inspectManual(
    await manualPdf(['Operation and Safety Manual\nManufacturer: JLG\nModel: 450AJ']),
  );
  assert.equal(f.checks[0].requiresAI, false);
});
test('II.2 unambiguous GENIE/Z-45 mismatch is correction, never a request to AI', async () => {
  const f = await inspectManual(
    await manualPdf(['Manual del fabricante\nMarca: GENIE\nModelo: Z-45']),
  );
  assert.equal(f.checks[0].requiresAI, false);
  assert.equal(f.checks[0].blockingOutcome, 'Subsanación requerida');
  assert.equal(f.checks[0].manualResolution.method, 'deterministic');
});
for (const [name, lines] of [
  ['unknown type', ['Marca: JLG\nModelo: 450AJ']],
  ['missing brand', ['Manual del fabricante\nModelo: 450AJ']],
  ['missing model', ['Manual del fabricante\nMarca: JLG']],
  ['model range', ['Manual del fabricante\nMarca: JLG\nModelo: 450AJ-510AJ']],
  ['ambiguous manufacturers', ['Manual del fabricante\nMarca: JLG / GENIE\nModelo: 450AJ']],
  ['no text layer', ['']],
])
  test(`II.2 ${name} remains requiresAI, not an invented match or mismatch`, async () => {
    const f = await inspectManual(await manualPdf(lines));
    assert.equal(f.checks[0].requiresAI, true);
    assert.equal(f.checks[0].blockingOutcome, undefined);
    assert.equal(f.checks[0].manualResolution.method, 'requires_ai');
  });
test('II.2 photo remains a technical-only check; physical presence is never inferred deterministically', async () => {
  const f = await inspectManual(photoJpeg(), 'manual-photo');
  assert.equal(f.checks[0].integrity, 'verified');
  assert.equal(f.checks[0].requiresAI, true);
  assert.equal(f.checks[0].imageWidth, 2);
  assert.equal(f.checks[0].manualResolution, undefined);
  assert.deepEqual(f.assessments, []);
});
test('II.2 crop preserves pages 1 and 2, excludes page 3 and document attachments/links, without changing original bytes', async () => {
  const source = await PDFDocument.load(
    await manualPdf(['FIRST PAGE', 'SECOND PAGE', 'THIRD-PAGE-ONLY']),
  );
  await source.attach(Buffer.from('ATTACHMENT-ONLY'), 'attachment.txt');
  source.getPage(0).node.set(
    PDFName.of('Annots'),
    source.context.obj([
      {
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [0, 0, 20, 20],
        Dest: [source.getPage(2).ref, 'Fit'],
      },
    ]),
  );
  const bytes = Buffer.from(await source.save()),
    original = Buffer.from(bytes);
  const crop = await firstManualPages(bytes, new AbortController().signal);
  assert.deepEqual(bytes, original);
  assert.deepEqual(crop.scope.pages, [1, 2]);
  assert.equal(crop.scope.sourcePageCount, 3);
  assert.notDeepEqual(crop.bytes, bytes);
  const pdf = await getDocumentProxy(new Uint8Array(crop.bytes));
  try {
    assert.equal(pdf.numPages, 2);
    const first = await (await pdf.getPage(1)).getTextContent();
    const second = await (await pdf.getPage(2)).getTextContent();
    assert.match(first.items.map((i) => i.str).join(' '), /FIRST PAGE/);
    assert.match(second.items.map((i) => i.str).join(' '), /SECOND PAGE/);
  } finally {
    await pdf.loadingTask.destroy();
  }
  const copied = await PDFDocument.load(crop.bytes);
  assert.equal(copied.catalog.has(PDFName.of('Names')), false);
  assert.equal(copied.getPage(0).node.has(PDFName.of('Annots')), false);
});
test('II.2 one-page manual still gets a new temporary representation of page 1 only', async () => {
  const bytes = await manualPdf(['FIRST']);
  const crop = await firstManualPages(bytes);
  assert.deepEqual(crop.scope.pages, [1]);
  assert.equal((await PDFDocument.load(crop.bytes)).getPageCount(), 1);
});
test('II.2 OpenAI receives ONLY two initial pages of a large complete manual and records source/transmission hashes', async () => {
  const bytes = await manualPdf(['FIRST PAGE', 'SECOND PAGE', 'THIRD-PAGE-ONLY'], 11 * mb);
  assert.ok(bytes.length > 10 * mb && bytes.length < 50 * mb);
  const original = Buffer.from(bytes),
    input = fixture(bytes),
    interpretations = [];
  let calls = 0;
  const provider = new OpenAIAltinaProvider({
    apiKey: 'TEST-ONLY',
    transport: async (_url, options) => {
      calls++;
      const body = JSON.parse(options.body);
      const sent = Buffer.from(body.input[0].content[1].file_data.split(',')[1], 'base64');
      assert.equal((await PDFDocument.load(sent)).getPageCount(), 2);
      assert.ok(sent.length < bytes.length / 10);
      assert.match(body.input[0].content[0].text, /páginas iniciales 1–2/);
      assert.equal(body.input[0].content.length, 2);
      return jsonResponse(openAIResponse(openAIExtraction('manual', 1)));
    },
  });
  const assessments = await provider.inspect(
    {
      evaluator: altinaEvaluators[1],
      evidence: [input.evidence],
      readEvidence: input.readEvidence,
      onInterpretation: async (i) => {
        interpretations.push(i);
      },
    },
    new AbortController().signal,
  );
  assert.equal(calls, 1);
  assert.equal(assessments[0].analyzed, true);
  assert.deepEqual(bytes, original);
  assert.equal(interpretations[0].hash, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(interpretations[0].scope.pages, [1, 2]);
  assert.notEqual(interpretations[0].hash, interpretations[0].scope.transmittedSha256);
  assert.equal(validInterpretations(interpretations), true);
  assert.ok(!JSON.stringify(interpretations).includes('base64'));
});
test('II.2 unknown first two pages return insufficient information without another request or more pages', async () => {
  const input = fixture(
    await manualPdf(['UNKNOWN COVER', 'UNKNOWN INDEX', 'Marca: JLG\nModelo: 450AJ']),
  );
  let calls = 0;
  const provider = new OpenAIAltinaProvider({
    apiKey: 'TEST-ONLY',
    transport: async () => {
      calls++;
      const extraction = openAIExtraction('manual');
      extraction.fields.brand = unknown();
      extraction.fields.models = unknown();
      return jsonResponse(openAIResponse(extraction));
    },
  });
  const assessments = await provider.inspect(
    {
      evaluator: altinaEvaluators[1],
      evidence: [input.evidence],
      readEvidence: input.readEvidence,
    },
    new AbortController().signal,
  );
  assert.equal(
    altinaEvaluators[1]
      .evaluate(input.snapshot, [input.evidence], assessments, '2026-11-07')
      .parts.find((p) => p.slotId === 'manual').outcome,
    'Información insuficiente',
  );
  assert.equal(calls, 1);
});
test('II.2 out-of-scope page references are rejected, not silently expanded', async () => {
  const input = fixture(await manualPdf(['FIRST', 'SECOND', 'THIRD']));
  const interpretations = [];
  const provider = new OpenAIAltinaProvider({
    apiKey: 'TEST-ONLY',
    transport: async () => jsonResponse(openAIResponse(openAIExtraction('manual', 3))),
  });
  await assert.rejects(
    provider.inspect(
      {
        evaluator: altinaEvaluators[1],
        evidence: [input.evidence],
        readEvidence: input.readEvidence,
        onInterpretation: async (i) => {
          interpretations.push(i);
        },
      },
      new AbortController().signal,
    ),
    { code: 'OPENAI_INVALID_SCHEMA' },
  );
  assert.equal(interpretations[0].extraction, null);
  assert.equal(interpretations[0].status, 'failed');
  assert.equal(validInterpretations(interpretations), true);
});
test('II.2 failed preparation is a technical error with trace, no complete-file fallback and no HTTP', async () => {
  const input = fixture(Buffer.from('%PDF-1.7\nINVALID'));
  let calls = 0;
  const preparations = [];
  const provider = new OpenAIAltinaProvider({
    apiKey: 'TEST-ONLY',
    transport: async () => {
      calls++;
      throw new Error('must not call');
    },
  });
  await assert.rejects(
    provider.inspect(
      {
        evaluator: altinaEvaluators[1],
        evidence: [input.evidence],
        readEvidence: input.readEvidence,
        onPreparation: async (p) => preparations.push(p),
      },
      new AbortController().signal,
    ),
    { code: 'OPENAI_MANUAL_PREPARATION' },
  );
  assert.equal(calls, 0);
  assert.equal(preparations[0].state, 'failed');
  assert.equal(preparations[0].errorCode, 'INVALID_PDF_STRUCTURE');
});
test('II.2 manual beyond local text page limit remains eligible for first-two-page interpretation; II.1 limit stays unchanged', async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 201; i++) pdf.addPage();
  const f = await inspectManual(Buffer.from(await pdf.save()));
  assert.equal(f.checks[0].pageCount, 201);
  assert.equal(f.checks[0].requiresAI, true);
  assert.equal(f.checks[0].blockingOutcome, undefined);
  assert.equal(f.checks[0].textExtractionComplete, false);
  const crop = await firstManualPages(await pdf.save());
  assert.deepEqual(crop.scope.pages, [1, 2]);
  assert.equal((await PDFDocument.load(crop.bytes)).getPageCount(), 2);
});

test('native dependency failure is classified separately from PDF corruption and startup detects it', async () => {
  const { checkPdfRuntime } = await import('../server/canvas-runtime.mjs');
  const broken = async () => {
    throw Error('native binding missing');
  };
  assert.deepEqual(await checkPdfRuntime(broken), {
    available: false,
    code: 'PROCESSING_DEPENDENCY_UNAVAILABLE',
  });
  await assert.rejects(
    firstManualPages(Buffer.from('INVALID PDF'), undefined, { canvasImport: broken }),
    { code: 'PROCESSING_DEPENDENCY_UNAVAILABLE' },
  );
  const runtime = await checkPdfRuntime();
  assert.deepEqual(runtime, { available: true });
});

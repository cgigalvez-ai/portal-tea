import { createHash } from 'node:crypto';
import { PDFDocument, PDFName } from 'pdf-lib';
import { getDocumentProxy, renderPageAsImage, createIsomorphicCanvasFactory } from 'unpdf';
import { canvasImport } from './canvas-runtime.mjs';
import {
  compareExtracted,
  normalizeIdentity,
} from '../src/features/accreditations/domain/deterministicEvidence.ts';
import { serialWithinRange } from '../src/features/accreditations/domain/certificateRules.ts';

/** Narrow, explicit textual proof. No guessing brands/models from prose or equipment appearance. */
export function resolveManualText(check, definition, snapshot, today, text = '') {
  const explicit = [];
  for (const match of text.matchAll(
    /(?:^|[;\n])[ \t]*(?:modelos?|models?)(?:[ \t]*[:=][ \t]*|[ \t]+)([^\n;]{1,160})/gimu,
  )) {
    const value = match[1].split(/\s+(?:serie|serial|marca|brand|fecha)\b/iu)[0].trim();
    const tokens = value.split(/\s*[,|]\s*|\s+\/\s*|\s*\/\s+|\s+(?:y|and)\s+/iu);
    if (
      tokens.every(
        (v) =>
          /^[A-Z0-9][A-Z0-9.-]{0,40}$/iu.test(v) &&
          /\d/.test(v) &&
          !/\d+[A-Z]+-\d+[A-Z]+/iu.test(v),
      )
    )
      explicit.push(...tokens.map(normalizeIdentity));
  }
  const models = [...new Set(explicit)];
  if (models.length) {
    check.modelsDetected = models;
    check.identity.model = {
      status: models.length === 1 ? 'identified' : 'ambiguous',
      ...(models.length === 1 ? { value: models[0] } : {}),
      candidates: models.slice(0, 8),
    };
  } else {
    const field = check.identity?.model;
    if (
      field?.status === 'identified' &&
      /[,/|+&]|\s(?:y|o|and|or)\s|\d+[A-Z]+-\d+[A-Z]+/iu.test(field.value)
    ) {
      field.status = 'ambiguous';
      delete field.value;
    }
  }
  const brand = check.identity?.brand;
  if (brand?.status === 'identified' && /[,/|+&]|\s(?:y|o|and|or)\s/iu.test(brand.value)) {
    brand.status = 'ambiguous';
    delete brand.value;
  }
  const rangeLabel =
    /(?:rango\s+(?:de\s+)?seri(?:e|es)|serial\s+(?:number\s+)?range|serial\s+nos?\.?)/iu;
  const ranges = [
    ...text.matchAll(
      /(?:rango\s+(?:de\s+)?seri(?:e|es)|serial\s+(?:number\s+)?range|serial\s+nos?\.?)[ \t]*[:=]?[ \t]*([A-Z0-9-]+)[ \t]+(?:a|al|to|through|[-–—])[ \t]+([A-Z0-9-]+)/gimu,
    ),
  ];
  if (ranges.length === 1) check.serialRange = { start: ranges[0][1], end: ranges[0][2] };
  else if (rangeLabel.test(text)) check.rangeAmbiguous = true;
  const assessment = compareExtracted(check, definition, snapshot, today);
  if (models.length) {
    assessment.models = models;
    if (models.length === 1) assessment.model = models[0];
    check.comparisons.model = models.includes(normalizeIdentity(snapshot.data.model ?? ''))
      ? 'MATCH'
      : 'MISMATCH';
    if (check.comparisons.model === 'MISMATCH') {
      check.blockingOutcome = 'Subsanación requerida';
      check.requiresAI = false;
      check.signals.push({
        code: 'MODEL_MISMATCH',
        message: 'El modelo del equipo no está incluido en el manual.',
      });
    }
  }
  if (check.serialRange) assessment.serialRange = check.serialRange;
  if (check.rangeAmbiguous) assessment.rangeAmbiguous = true;
  const range = serialWithinRange(snapshot.data.serial ?? '', check.serialRange);
  if (range === 'MISMATCH') {
    check.blockingOutcome = 'Subsanación requerida';
    check.requiresAI = false;
    check.signals.push({
      code: 'SERIAL_RANGE_MISMATCH',
      message: 'La serie del equipo está fuera del rango declarado en el manual.',
    });
  }
  const manualTitle = check.documentTitles?.some((title) =>
    /^(?:manual\s+(?:del\s+fabricante|de\s+(?:operaci[oó]n|instrucciones|servicio|mantenimiento)|del\s+operador)|(?:operator'?s?|manufacturer'?s?|operation(?:\s+and\s+safety)?|operating|service)\s+manual)\b/iu.test(
      title,
    ),
  );
  const certain =
    check.textExtractionComplete === true &&
    manualTitle &&
    check.comparisons.brand === 'MATCH' &&
    check.comparisons.model === 'MATCH' &&
    !check.rangeAmbiguous &&
    (range === 'MATCH' || range === 'NOT_AVAILABLE');
  if (certain && !check.blockingOutcome) {
    check.requiresAI = false;
    assessment.legible = true;
    assessment.matchesDocumentType = true;
    check.signals.push({
      code: 'MANUAL_TEXT_IDENTIFIED',
      message: 'Manual del fabricante identificado para el equipo.',
    });
  }
  check.manualResolution = {
    version: 'manual-text-2',
    method: check.requiresAI ? 'requires_ai' : 'deterministic',
    documentType: manualTitle ? 'manufacturer_manual' : null,
  };
  return assessment;
}

export class ManualPreparationError extends Error {
  constructor(code, condition) {
    super(code);
    this.code = code;
    this.condition = condition;
  }
}
/** Independent of full-text limits. Source bytes are never a transport fallback. */
export async function firstManualPages(bytes, signal, options = {}) {
  signal?.throwIfAborted();
  let sourcePageCount,
    body,
    method = 'pdf-lib',
    condition;
  try {
    const source = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    sourcePageCount = source.getPageCount();
    if (!sourcePageCount) throw new Error('NO_PAGES');
    const indices = Array.from({ length: Math.min(2, sourcePageCount) }, (_, i) => i);
    for (const index of indices)
      for (const key of ['Annots', 'AA', 'Metadata', 'PieceInfo', 'PresSteps', 'Thumb'])
        source.getPage(index).node.delete(PDFName.of(key));
    const preview = await PDFDocument.create();
    for (const page of await preview.copyPages(source, indices)) preview.addPage(page);
    body = Buffer.from(await preview.save({ addDefaultPage: false }));
  } catch (copyError) {
    if (signal?.aborted) throw copyError;
    let pdf;
    try {
      const loadCanvas = options.canvasImport ?? canvasImport;
      let CanvasFactory;
      try {
        await loadCanvas();
        CanvasFactory = await createIsomorphicCanvasFactory(loadCanvas);
      } catch {
        throw new ManualPreparationError('PROCESSING_DEPENDENCY_UNAVAILABLE');
      }
      pdf = await getDocumentProxy(new Uint8Array(bytes), {
        CanvasFactory,
        isEvalSupported: false,
        useWorkerFetch: false,
        disableFontFace: true,
        useSystemFonts: true,
        verbosity: 0,
        maxImageSize: 24000000,
        stopAtErrors: true,
      });
      sourcePageCount = pdf.numPages;
      condition =
        (await pdf.getPermissions()) !== null
          ? 'ENCRYPTED_BUT_READABLE'
          : 'PAGE_EXTRACTION_UNSUPPORTED';
      const preview = await PDFDocument.create();
      for (let n = 1; n <= Math.min(2, sourcePageCount); n++) {
        signal?.throwIfAborted();
        const page = await pdf.getPage(n),
          viewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1500 / viewport.width, 2200 / viewport.height);
        if (!Number.isFinite(scale) || scale <= 0) throw new Error('INVALID_PAGE');
        const image = await preview.embedPng(
          await renderPageAsImage(pdf, n, { scale, canvasImport: loadCanvas }),
        );
        const target = preview.addPage([viewport.width, viewport.height]);
        target.drawImage(image, { x: 0, y: 0, width: viewport.width, height: viewport.height });
        page.cleanup();
      }
      body = Buffer.from(await preview.save({ addDefaultPage: false }));
      method = 'unpdf-render';
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof ManualPreparationError) throw error;
      throw new ManualPreparationError(
        error.name === 'PasswordException'
          ? 'PASSWORD_REQUIRED'
          : !pdf
            ? 'INVALID_PDF_STRUCTURE'
            : 'PDF_LIBRARY_ERROR',
        condition ??
          (copyError.name === 'EncryptedPDFError' ? 'ENCRYPTION_UNSUPPORTED' : undefined),
      );
    } finally {
      await pdf?.loadingTask.destroy();
    }
  }
  signal?.throwIfAborted();
  if (!body?.length || body.length >= 50000000)
    throw new ManualPreparationError('PAGE_EXTRACTION_UNSUPPORTED', condition);
  return {
    bytes: body,
    scope: {
      pages: Array.from({ length: Math.min(2, sourcePageCount) }, (_, i) => i + 1),
      sourcePageCount,
      transmittedSize: body.length,
      transmittedSha256: createHash('sha256').update(body).digest('hex'),
      method,
      condition,
    },
  };
}

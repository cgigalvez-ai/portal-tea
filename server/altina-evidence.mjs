import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { getDocumentProxy } from 'unpdf';
import jpeg from 'jpeg-js';
import { decode as decodePng } from 'fast-png';
import {
  evidenceFileLimit,
  isManufacturerManual,
} from '../src/features/accreditations/domain/rules.ts';
import { resolveManualText } from './altina-manual.mjs';
import { extractTechnicalQuantities } from '../src/features/accreditations/domain/technicalQuantities.ts';
import { certificateValidity } from '../src/features/accreditations/domain/certificateRules.ts';
import {
  extractIdentity,
  extractDocumentIndicators,
  extractDates,
  compareExtracted,
  flagDuplicateEvidence,
} from '../src/features/accreditations/domain/deterministicEvidence.ts';

const maxPixels = 24_000_000,
  maxPages = 200,
  maxCharacters = 200_000;
const extensions = {
  'application/pdf': ['pdf'],
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
};
const signal = (check, code, message, blockingOutcome) => {
  check.signals.push({ code, message });
  if (blockingOutcome) {
    check.blockingOutcome = blockingOutcome;
    check.requiresAI = false;
  }
};
function actualMime(bytes) {
  if (bytes.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  return null;
}
function checkPng(bytes) {
  if (bytes.length < 33) throw new Error('INVALID_IMAGE');
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (!width || !height || width > 20000 || height > 20000 || width * height > maxPixels)
    throw new Error('IMAGE_RESOURCE_LIMIT');
  let offset = 8,
    ended = false;
  const idat = [];
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) throw new Error('INVALID_IMAGE');
    const size = bytes.readUInt32BE(offset),
      type = bytes.toString('ascii', offset + 4, offset + 8);
    if (offset + 12 + size > bytes.length) throw new Error('INVALID_IMAGE');
    if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + size));
    if (type === 'IEND') {
      ended = true;
      if (size !== 0 || offset + 12 !== bytes.length) throw new Error('INVALID_IMAGE');
    }
    offset += size + 12;
  }
  if (!ended || !idat.length) throw new Error('INVALID_IMAGE');
  // Bound decompression before the existing PNG decoder allocates pixel data.
  inflateSync(Buffer.concat(idat), { maxOutputLength: 128 * 1024 * 1024 });
  const decoded = decodePng(bytes, { checkCrc: true });
  return { width: decoded.width, height: decoded.height };
}
function checkJpeg(bytes) {
  if (bytes.lastIndexOf(Buffer.from([255, 217])) < 2) throw new Error('INVALID_IMAGE');
  const decoded = jpeg.decode(bytes, {
    useTArray: true,
    tolerantDecoding: false,
    maxResolutionInMP: 24,
    maxMemoryUsageInMB: 128,
    formatAsRGBA: false,
  });
  if (!decoded.width || !decoded.height) throw new Error('INVALID_IMAGE');
  return { width: decoded.width, height: decoded.height };
}
async function inspectPdf(check, bytes, abortSignal) {
  const manual = isManufacturerManual(check.requirementId, check.slotId);
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes), {
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      maxImageSize: maxPixels,
      stopAtErrors: true,
      verbosity: 0,
    });
    check.pdfProtected = (await pdf.getPermissions()) !== null;
    check.pageCount = pdf.numPages;
    check.textExtractionComplete = false;
    if (manual) {
      check.textExtractionComplete = false;
      check.fileReadable = true;
      check.integrity = 'verified';
      check.validationScope = 'pdf_structure_and_text';
    }
    if (pdf.numPages > maxPages) {
      signal(
        check,
        'PDF_RESOURCE_LIMIT',
        manual
          ? 'La información del manual requiere interpretación documental.'
          : 'El PDF supera las 200 páginas admitidas por Altina; requiere revisión documental.',
        manual ? undefined : 'Información insuficiente',
      );
      return '';
    }
    let text = '';
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      abortSignal?.throwIfAborted();
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let lastY;
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        const y = item.transform?.[5];
        if (lastY !== undefined && y !== undefined && Math.abs(lastY - y) > 2) text += '\n';
        text += item.str + (item.hasEOL ? '\n' : ' ');
        lastY = y;
        if (text.length > maxCharacters) {
          signal(
            check,
            'TEXT_RESOURCE_LIMIT',
            manual
              ? 'La información del manual requiere interpretación documental.'
              : 'Altina no pudo completar la lectura del PDF por su extensión; requiere revisión documental.',
            manual ? undefined : 'Información insuficiente',
          );
          return '';
        }
      }
      text += '\n';
      page.cleanup();
    }
    check.fileReadable = true;
    check.textExtractionComplete = true;
    check.integrity = 'verified';
    check.validationScope = 'pdf_structure_and_text';
    check.textLayerAvailable = /[\p{L}\p{N}]{3}/u.test(text);
    if (!check.textLayerAvailable)
      signal(
        check,
        'TEXT_LAYER_NOT_AVAILABLE',
        'No se encontró texto aprovechable; requiere análisis documental.',
      );
    return text;
  } catch (error) {
    if (abortSignal?.aborted) throw error;
    check.fileReadable = false;
    if (error.name === 'PasswordException') {
      check.pdfProtected = true;
      signal(
        check,
        'PDF_PROTECTED',
        'El PDF está protegido y no puede procesarse.',
        'Subsanación requerida',
      );
    } else {
      check.integrity = 'invalid';
      signal(check, 'PDF_UNREADABLE', 'Archivo PDF no puede procesarse.', 'Subsanación requerida');
    }
    return '';
  } finally {
    await pdf?.loadingTask.destroy();
  }
}
/** Reads bytes once, never writes files, never classifies document meaning or photograph content. */
export async function inspectEvidence({
  evidence,
  snapshot,
  readEvidence,
  signal: abortSignal,
  expectedFormat,
}) {
  const check = {
    evidenceId: evidence.archivoId,
    requirementId: evidence.requisitoId,
    slotId: evidence.slotId,
    evidenceVersion: evidence.version,
    associationValid: false,
    fileExists: null,
    fileReadable: null,
    actualMime: null,
    mimeValid: null,
    extensionValid: null,
    sizeValid: null,
    empty: null,
    integrity: 'unverified',
    duplicateEvidence: [],
    requiresAI: true,
    signals: [],
  };
  const current = snapshot.evidence.find((e) => e.archivoId === evidence.archivoId && !e.archived);
  check.associationValid =
    !!current &&
    current.expedienteId === snapshot.expedienteId &&
    evidence.expedienteId === snapshot.expedienteId &&
    current.requisitoId === evidence.requisitoId &&
    current.slotId === evidence.slotId &&
    current.externalFileId === evidence.externalFileId &&
    current.version === evidence.version &&
    ['filename', 'mimeType', 'size'].every((key) => current[key] === evidence[key]) &&
    Number.isSafeInteger(evidence.version) &&
    evidence.version >= 1 &&
    evidence.version <= snapshot.version;
  if (!check.associationValid) {
    signal(
      check,
      'EVIDENCE_CONTEXT_INVALID',
      'La evidencia no corresponde al expediente, requisito, slot o versión.',
      'Subsanación requerida',
    );
    return { check, text: '' };
  }
  let bytes;
  try {
    abortSignal?.throwIfAborted();
    bytes = Buffer.from(await readEvidence(evidence.archivoId));
    check.fileExists = true;
  } catch (error) {
    if (abortSignal?.aborted) throw error;
    if (error.resourceMissing || error.status === 404) {
      check.fileExists = false;
      signal(
        check,
        'FILE_NOT_FOUND',
        'No se encuentra el archivo de la evidencia.',
        'Subsanación requerida',
      );
    } else if (
      [
        'EVIDENCE_CONTEXT_INVALID',
        'EVIDENCE_INTEGRITY_MISMATCH',
        'FILE_SIGNATURE_INVALID',
      ].includes(error.code)
    ) {
      if (error.code === 'EVIDENCE_INTEGRITY_MISMATCH' || error.code === 'FILE_SIGNATURE_INVALID')
        check.fileExists = true;
      if (error.code === 'EVIDENCE_CONTEXT_INVALID') check.associationValid = false;
      signal(
        check,
        error.code,
        error.code === 'EVIDENCE_INTEGRITY_MISMATCH'
          ? 'La integridad de la evidencia cambió.'
          : 'El archivo no corresponde al formato o asociación esperados.',
        'Subsanación requerida',
      );
    } else throw error; // Google/network/auth failures are technical failures, never an invented missing file.
    return { check, text: '' };
  }
  check.sha256 = createHash('sha256').update(bytes).digest('hex');
  check.empty = bytes.length === 0;
  check.sizeValid =
    bytes.length === evidence.size &&
    bytes.length > 0 &&
    bytes.length <= evidenceFileLimit(evidence.requisitoId, evidence.slotId);
  if (check.empty || !check.sizeValid) {
    signal(
      check,
      check.empty ? 'FILE_EMPTY' : 'FILE_SIZE_INVALID',
      check.empty ? 'El archivo está vacío.' : 'El tamaño de la evidencia no es válido.',
      'Subsanación requerida',
    );
    return { check, text: '' };
  }
  check.actualMime = actualMime(bytes);
  check.mimeValid = check.actualMime === evidence.mimeType && check.actualMime !== null;
  const extension = evidence.filename.split('.').at(-1)?.toLowerCase();
  check.extensionValid = extensions[check.actualMime]?.includes(extension) ?? false;
  const slotFormatValid =
    expectedFormat === 'pdf'
      ? check.actualMime === 'application/pdf'
      : expectedFormat === 'image'
        ? check.actualMime?.startsWith('image/')
        : true;
  if (!check.mimeValid || !check.extensionValid || !slotFormatValid) {
    signal(
      check,
      'FILE_FORMAT_INVALID',
      'El formato real, MIME o extensión del archivo no coinciden.',
      'Subsanación requerida',
    );
    return { check, text: '' };
  }
  if (check.actualMime === 'application/pdf')
    return { check, text: await inspectPdf(check, bytes, abortSignal) };
  try {
    const { width, height } = check.actualMime === 'image/png' ? checkPng(bytes) : checkJpeg(bytes);
    check.validationScope = 'image_decode';
    check.imageWidth = width;
    check.imageHeight = height;
    check.fileReadable = true;
    check.integrity = 'verified';
  } catch (error) {
    check.fileReadable = false;
    const limited = /limit|memory|resolution|resource|outputlength/i.test(error.message);
    if (!limited) check.integrity = 'invalid';
    signal(
      check,
      limited ? 'IMAGE_RESOURCE_LIMIT' : 'IMAGE_CORRUPT',
      limited
        ? 'La imagen supera las dimensiones admitidas para el análisis de Altina.'
        : 'La fotografía no puede procesarse; su contenido está incompleto o corrupto.',
      limited ? 'Información insuficiente' : 'Subsanación requerida',
    );
  }
  return { check, text: '' };
}
export async function prepareDeterministicEvidence(
  snapshot,
  definitions,
  readEvidence,
  abortSignal,
) {
  const checks = [];
  const assessments = [];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  for (const evidence of snapshot.evidence.filter((e) => !e.archived)) {
    abortSignal?.throwIfAborted();
    const definition = definitions.find((d) => d.requirementId === evidence.requisitoId);
    const { check, text } = await inspectEvidence({
      evidence,
      snapshot,
      readEvidence,
      signal: abortSignal,
      expectedFormat: definition?.evidenceFormats?.[evidence.slotId],
    });
    if (text && definition?.comparisons[check.slotId]) {
      check.identity = extractIdentity(text);
      if (check.slotId === 'certificate') check.quantities = extractTechnicalQuantities(text);
      if (definition.dateSlots?.includes(check.slotId)) {
        check.datesDetected = extractDates(text);
        if (
          check.datesDetected.inspectedOn?.status === 'ambiguous' ||
          (check.datesDetected.inspectedOn?.status !== 'identified' &&
            check.datesDetected.issuedOn.status === 'ambiguous')
        )
          signal(
            check,
            'AMBIGUOUS_DATES',
            'La fecha de inspección o emisión no puede determinarse inequívocamente.',
          );
      }
      const indicators = extractDocumentIndicators(text);
      check.documentIndicators = indicators.words;
      check.documentTitles = indicators.titles;
      if (isManufacturerManual(check.requirementId, check.slotId))
        check.documentTitles = [
          ...new Set([
            ...indicators.titles,
            ...text
              .split('\n')
              .map((line) => line.trim())
              .filter(
                (line) =>
                  /^(?:operator'?s?|manufacturer'?s?|operation(?:\s+and\s+safety)?|operating|service)\s+manual\b/iu.test(
                    line,
                  ) && line.length <= 120,
              ),
          ]),
        ].slice(0, 5);
      check.equipmentDesignation = indicators.equipmentDesignation;
      const assessment = isManufacturerManual(check.requirementId, check.slotId)
        ? resolveManualText(check, definition, snapshot, today, text)
        : compareExtracted(check, definition, snapshot, today);
      if (
        check.slotId === 'certificate' &&
        !check.blockingOutcome &&
        check.textExtractionComplete &&
        check.comparisons?.serial === 'MATCH' &&
        indicators.titles.some((t) => /^certificado\s+(?:de\s+)?operatividad\b/iu.test(t)) &&
        certificateValidity(assessment, today).state === 'VALID'
      ) {
        assessment.legible = true;
        assessment.matchesDocumentType = true;
        check.requiresAI = false;
      }
      assessments.push(assessment);
    }
    if (isManufacturerManual(check.requirementId, check.slotId) && !check.manualResolution)
      check.manualResolution = {
        version: 'manual-text-2',
        method: check.requiresAI ? 'requires_ai' : 'deterministic',
        documentType: null,
      };
    checks.push(check);
  }
  flagDuplicateEvidence(checks);
  return { checks, assessments };
}

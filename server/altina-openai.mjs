import { createHash } from 'node:crypto';
import { firstManualPages, ManualPreparationError } from './altina-manual.mjs';
import {
  evidenceFileLimit,
  isManufacturerManual,
} from '../src/features/accreditations/domain/rules.ts';
import {
  ALTINA_PROMPT_VERSION,
  EVIDENCE_INSTRUCTIONS,
  evidenceTask,
  validateExtraction,
  extractionAssessment,
} from './altina-openai-schema.mjs';

export class AltinaOpenAIError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
/** Standard USD estimate, not billing. Unknown model/usage/tier remains unknown, never zero. */
export function openAIUsage(response) {
  if (!response?.usage) return null;
  const inputTokens = count(response.usage.input_tokens);
  const outputTokens = count(response.usage.output_tokens);
  const cachedInputTokens = count(response.usage.input_tokens_details?.cached_tokens);
  const written = count(response.usage.input_tokens_details?.cache_write_tokens);
  const cacheWrite30mTokens =
    written === 0
      ? 0
      : count(response.usage.input_tokens_details?.cache_write_tokens_details?.ttl_30m_tokens);
  const cacheWrite12hTokens =
    written === 0
      ? 0
      : count(response.usage.input_tokens_details?.cache_write_tokens_details?.ttl_12h_tokens);
  const known =
    response.model === 'gpt-6.1-terra' &&
    response.service_tier === 'default' &&
    inputTokens !== null &&
    outputTokens !== null &&
    cachedInputTokens !== null &&
    written !== null &&
    cacheWrite30mTokens !== null &&
    cacheWrite12hTokens !== null &&
    cacheWrite30mTokens + cacheWrite12hTokens === written &&
    cachedInputTokens + written <= inputTokens;
  const long = inputTokens > 272000;
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens,
    cacheWrite30mTokens,
    cacheWrite12hTokens,
    estimatedCost: known
      ? ((inputTokens -
          cachedInputTokens -
          written +
          cacheWrite30mTokens * 1.25 +
          cacheWrite12hTokens * 2.5) *
          (long ? 2 : 1) +
          cachedInputTokens * (long ? 0.1 : 0.05) +
          outputTokens * (long ? 7.5 : 5)) /
        1000000
      : null,
    currency: 'USD',
    priceVersion: known ? 'gpt-6.1-terra-standard-2026-11-07' : null,
  };
}
export function interpretationConsumption(interpretations) {
  if (!interpretations.length) return null;
  const sum = (key) =>
    interpretations.every((i) => i.usage?.[key] !== null && i.usage?.[key] !== undefined)
      ? interpretations.reduce((total, i) => total + i.usage[key], 0)
      : undefined;
  const inputTokens = sum('inputTokens'),
    outputTokens = sum('outputTokens'),
    cost = sum('estimatedCost');
  return {
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(cost !== undefined ? { cost, currency: 'USD' } : {}),
  };
}
const safeId = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value) ? value : null;
async function responseBody(response) {
  if (Number(response.headers?.get('content-length')) > 262144)
    throw new AltinaOpenAIError('OPENAI_INVALID_RESPONSE');
  const text = await response.text();
  if (text.length > 262144) throw new AltinaOpenAIError('OPENAI_INVALID_RESPONSE');
  try {
    return JSON.parse(text);
  } catch {
    throw new AltinaOpenAIError('OPENAI_INVALID_JSON');
  }
}
function outputExtraction(response, task, image) {
  const parts = Array.isArray(response.output)
    ? response.output.flatMap((o) =>
        o.type === 'message' && Array.isArray(o.content) ? o.content : [],
      )
    : [];
  if (parts.some((p) => p.type === 'refusal')) throw new AltinaOpenAIError('OPENAI_REFUSAL');
  if (response.status !== 'completed') throw new AltinaOpenAIError('OPENAI_INCOMPLETE');
  const texts = parts.filter((p) => p.type === 'output_text');
  if (texts.length !== 1 || typeof texts[0].text !== 'string')
    throw new AltinaOpenAIError('OPENAI_INVALID_RESPONSE');
  let extraction;
  try {
    extraction = JSON.parse(texts[0].text);
  } catch {
    throw new AltinaOpenAIError('OPENAI_INVALID_JSON');
  }
  try {
    return validateExtraction(task, extraction, image);
  } catch {
    throw new AltinaOpenAIError('OPENAI_INVALID_SCHEMA');
  }
}
/** Backend-only. No shared request state, uploads, conversations, retries, tools or fallback. */
export class OpenAIAltinaProvider {
  id = 'openai';
  simulated = false;
  #apiKey;
  #transport;
  constructor({
    apiKey,
    model = 'gpt-6.1-terra',
    reasoningEffort = 'medium',
    transport = fetch,
  } = {}) {
    if (
      typeof apiKey !== 'string' ||
      !apiKey.trim() ||
      /[\r\n]/.test(apiKey) ||
      typeof model !== 'string' ||
      !/^[a-zA-Z0-9_.:-]{1,100}$/.test(model) ||
      !['none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(reasoningEffort)
    )
      throw new AltinaOpenAIError('OPENAI_CONFIGURATION');
    this.#apiKey = apiKey.trim();
    this.#transport = transport;
    this.model = model;
    this.reasoningEffort = reasoningEffort;
  }
  async inspect(
    {
      evaluator,
      evidence,
      readEvidence,
      onInterpretation,
      onPreparation,
      previousInterpretations = [],
      onReuse,
    },
    signal,
  ) {
    const assessments = [];
    for (const file of evidence) {
      signal.throwIfAborted();
      const task = evidenceTask(evaluator.requirementId, file.slotId);
      const bytes = await readEvidence(file.archivoId);
      signal.throwIfAborted();
      const pdf = file.mimeType === 'application/pdf';
      const manual = isManufacturerManual(evaluator.requirementId, file.slotId);
      if (
        !bytes.length ||
        bytes.length > evidenceFileLimit(evaluator.requirementId, file.slotId) ||
        (manual && !pdf) ||
        (!pdf && !['image/png', 'image/jpeg'].includes(file.mimeType))
      )
        throw new AltinaOpenAIError('OPENAI_UNSUPPORTED_EVIDENCE');
      const reused = findReusableInterpretation(previousInterpretations, {
        file,
        evaluator,
        bytes,
        model: this.model,
      });
      if (reused) {
        await onReuse?.({
          sourceRunId: reused.runId,
          evidenceId: file.archivoId,
          requirementId: evaluator.requirementId,
          slotId: file.slotId,
          hash: reused.interpretation.hash,
          responseId: reused.interpretation.responseId,
        });
        assessments.push({
          ...extractionAssessment(file, reused.interpretation.extraction),
          hash: reused.interpretation.hash,
        });
        continue;
      }
      let preview;
      if (manual) {
        const preparation = {
          evidenceId: file.archivoId,
          requirementId: evaluator.requirementId,
          slotId: file.slotId,
          sourceHash: createHash('sha256').update(bytes).digest('hex'),
          pages: [1, 2],
          state: 'failed',
          startedAt: new Date().toISOString(),
          finishedAt: '',
        };
        try {
          preview = await firstManualPages(bytes, signal);
        } catch (error) {
          if (signal.aborted) throw error;
          Object.assign(preparation, {
            errorCode: error instanceof ManualPreparationError ? error.code : 'PDF_LIBRARY_ERROR',
            condition: error.condition,
            finishedAt: new Date().toISOString(),
          });
          await onPreparation?.(preparation);
          throw new AltinaOpenAIError('OPENAI_MANUAL_PREPARATION');
        }
        Object.assign(preparation, {
          state: 'completed',
          pages: preview.scope.pages,
          method: preview.scope.method,
          condition: preview.scope.condition,
          finishedAt: new Date().toISOString(),
        });
        await onPreparation?.(preparation);
      }
      const transmitted = manual ? preview.bytes : bytes;
      const data = `data:${file.mimeType};base64,${Buffer.from(transmitted).toString('base64')}`;
      const request = {
        model: this.model,
        reasoning: { effort: this.reasoningEffort },
        store: false,
        tools: [],
        service_tier: 'default',
        max_output_tokens: 6000,
        instructions: EVIDENCE_INSTRUCTIONS,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text:
                  task.instruction +
                  (manual
                    ? '\nSolo se proporcionan las páginas iniciales 1–2 (o la única página existente). No extrapoles el contenido del resto del manual. Si no permiten identificar un dato, devuélvelo como no identificado.'
                    : ''),
              },
              pdf
                ? { type: 'input_file', filename: 'evidence.pdf', file_data: data }
                : { type: 'input_image', image_url: data, detail: 'high' },
            ],
          },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'altina_evidence',
            strict: true,
            schema: task.schema,
          },
        },
      };
      const analysis = {
        evidenceId: file.archivoId,
        evidenceVersion: file.version,
        slotId: file.slotId,
        hash: createHash('sha256').update(bytes).digest('hex'),
        requirementId: evaluator.requirementId,
        evaluatorVersion: evaluator.version,
        promptVersion: manual ? 'altina-manual-first-pages-2' : ALTINA_PROMPT_VERSION,
        provider: 'openai',
        model: this.model,
        configuredModel: this.model,
        responseId: null,
        requestedAt: new Date().toISOString(),
        finishedAt: '',
        status: 'failed',
        usage: null,
        extraction: null,
        ...(preview ? { scope: preview.scope } : {}),
      };
      let failure;
      try {
        const response = await this.#transport('https://api.openai.com/v1/responses', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.#apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
          signal,
        });
        const body = await responseBody(response);
        signal.throwIfAborted();
        analysis.responseId = safeId(body.id);
        analysis.model = safeId(body.model) ?? this.model;
        analysis.usage = openAIUsage(body);
        if (!response.ok)
          throw new AltinaOpenAIError(
            body.error?.code === 'insufficient_quota'
              ? 'OPENAI_QUOTA'
              : `OPENAI_HTTP_${response.status}`,
          );
        analysis.extraction = outputExtraction(body, task, !pdf);
        if (
          preview &&
          Object.values(analysis.extraction.fields).some(
            (f) => f.page !== null && !preview.scope.pages.includes(f.page),
          )
        )
          throw new AltinaOpenAIError('OPENAI_INVALID_SCHEMA');
        analysis.status = 'completed';
      } catch (error) {
        // Neither transport errors nor upstream bodies are exposed/logged (may contain secrets).
        analysis.extraction = null;
        failure = new AltinaOpenAIError(
          signal.aborted
            ? 'TIMEOUT'
            : error instanceof AltinaOpenAIError
              ? error.code
              : 'OPENAI_NETWORK',
        );
        analysis.errorCode = failure.code;
      }
      analysis.finishedAt = new Date().toISOString();
      // Persist each received response before the next evidence; a later failure cannot erase it.
      if (!signal.aborted) await onInterpretation?.(analysis);
      if (failure) throw failure;
      signal.throwIfAborted();
      assessments.push({ ...extractionAssessment(file, analysis.extraction), hash: analysis.hash });
    }
    return assessments;
  }
}

/** Backward-compatible guard for the optional, server-generated interpretation trace. */
export function validInterpretations(items) {
  if (!Array.isArray(items) || items.length > 30) return false;
  const evidenceIds = new Set(),
    responseIds = new Set();
  return items.every((i) => {
    try {
      if (
        !i ||
        i.provider !== 'openai' ||
        !safeId(i.model) ||
        typeof i.evidenceId !== 'string' ||
        evidenceIds.has(i.evidenceId) ||
        !Number.isSafeInteger(i.evidenceVersion) ||
        i.evidenceVersion < 1 ||
        !/^[a-f0-9]{64}$/.test(i.hash) ||
        typeof i.promptVersion !== 'string' ||
        typeof i.evaluatorVersion !== 'string' ||
        !Number.isFinite(Date.parse(i.requestedAt)) ||
        !Number.isFinite(Date.parse(i.finishedAt)) ||
        (i.responseId !== null && (!safeId(i.responseId) || responseIds.has(i.responseId))) ||
        !['completed', 'failed'].includes(i.status)
      )
        return false;
      const task = evidenceTask(
        i.requirementId,
        i.slotId,
        ['altina-evidence-1', 'altina-manual-first-pages-1'].includes(i.promptVersion),
      );
      if (
        i.scope !== undefined &&
        (!isManufacturerManual(i.requirementId, i.slotId) ||
          !Array.isArray(i.scope.pages) ||
          i.scope.pages.length < 1 ||
          i.scope.pages.length > 2 ||
          i.scope.pages.some((p, index) => p !== index + 1) ||
          !Number.isSafeInteger(i.scope.sourcePageCount) ||
          i.scope.sourcePageCount < i.scope.pages.length ||
          !Number.isSafeInteger(i.scope.transmittedSize) ||
          i.scope.transmittedSize <= 0 ||
          i.scope.transmittedSize >= 50_000_000 ||
          !/^[a-f0-9]{64}$/.test(i.scope.transmittedSha256))
      )
        return false;
      if (i.status === 'completed') validateExtraction(task, i.extraction);
      else if (i.extraction !== null || !/^(OPENAI_[A-Z_0-9]+|TIMEOUT)$/.test(i.errorCode))
        return false;
      if (
        i.scope &&
        i.extraction &&
        Object.values(i.extraction.fields).some(
          (f) => f.page !== null && !i.scope.pages.includes(f.page),
        )
      )
        return false;
      if (
        i.usage !== null &&
        (!i.usage ||
          i.usage.currency !== 'USD' ||
          [
            'inputTokens',
            'outputTokens',
            'cachedInputTokens',
            'cacheWrite30mTokens',
            'cacheWrite12hTokens',
          ].some((key) => i.usage[key] !== null && count(i.usage[key]) === null) ||
          (i.usage.estimatedCost !== null &&
            (!Number.isFinite(i.usage.estimatedCost) || i.usage.estimatedCost < 0)) ||
          (i.usage.priceVersion !== null && typeof i.usage.priceVersion !== 'string'))
      )
        return false;
      evidenceIds.add(i.evidenceId);
      if (i.responseId) responseIds.add(i.responseId);
      return true;
    } catch {
      return false;
    }
  });
}

/** Reuse only context-free, validated extraction of the exact same evidence. Rules are always re-run. */
export function findReusableInterpretation(previous, { file, evaluator, bytes, model }) {
  const hash = createHash('sha256').update(bytes).digest('hex');
  const prompt = isManufacturerManual(evaluator.requirementId, file.slotId)
    ? 'altina-manual-first-pages-2'
    : ALTINA_PROMPT_VERSION;
  return previous.find(
    ({ runId, interpretation: i }) =>
      typeof runId === 'string' &&
      i?.status === 'completed' &&
      i.provider === 'openai' &&
      i.responseId &&
      i.evidenceId === file.archivoId &&
      i.evidenceVersion === file.version &&
      i.requirementId === evaluator.requirementId &&
      i.slotId === file.slotId &&
      i.hash === hash &&
      i.evaluatorVersion === evaluator.version &&
      i.promptVersion === prompt &&
      (i.configuredModel ?? i.model) === model &&
      validInterpretations([i]),
  );
}

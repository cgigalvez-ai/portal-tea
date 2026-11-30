import { prepareDeterministicEvidence } from './altina-evidence.mjs';
import {
  AltinaOpenAIError,
  interpretationConsumption,
  validInterpretations,
} from './altina-openai.mjs';
import {
  DETERMINISTIC_VERSION,
  deterministicRequirementResult,
  validDeterministicChecks,
} from '../src/features/accreditations/domain/deterministicEvidence.ts';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  ALTINA_LOGIC_VERSION,
  altinaResults,
} from '../src/features/accreditations/domain/altina.ts';
import {
  activeAltinaEvaluators,
  evaluatorEvidence,
  deterministicAltinaResult,
  aggregateAltina,
} from '../src/features/accreditations/domain/altinaEvaluators.ts';

export function newAltinaRun(record, commandId, enabled, provider, previousRunId) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    expedienteId: record.id,
    presentationId: record.submittedSnapshots.at(-1).id,
    expedienteVersion: record.version,
    requirementsVersion: record.requirementsVersion,
    state: enabled ? 'Pendiente' : 'No ejecutada por configuración',
    requestedAt: now,
    updatedAt: now,
    ...(!enabled ? { finishedAt: now } : {}),
    provider: { id: provider.id, simulated: provider.simulated },
    logicVersion: ALTINA_LOGIC_VERSION,
    outcome: null,
    results: [],
    consumption: null,
    commandId,
    ...(previousRunId ? { previousRunId } : {}),
  };
}
export function decodeAltina(rows) {
  // A logical execution may span cells when its structured traces exceed Sheets' cell budget.
  const groups = new Map(),
    ordinary = [];
  for (const row of rows) {
    const match = row[0]?.match(/^(.+)~(\d{3})$/);
    if (!match) {
      ordinary.push(row);
      continue;
    }
    const [, , index] = match;
    const base = match[1],
      parts = groups.get(base) ?? [];
    if (parts[Number(index)] || row[6]?.length > 40000)
      throw new Error('Fragmentos Altina no válidos.');
    parts[Number(index)] = row;
    groups.set(base, parts);
  }
  for (const [id, parts] of groups) {
    if (
      parts.length > 16 ||
      Object.keys(parts).length !== parts.length ||
      ordinary.some((r) => r[0] === id) ||
      parts.some((r) => r.slice(1, 6).join('/') !== parts[0].slice(1, 6).join('/'))
    )
      throw new Error('Fragmentos Altina no válidos.');
    ordinary.push([id, ...parts[0].slice(1, 6), parts.map((r) => r[6]).join('')]);
  }
  const ids = new Set();
  return ordinary.map(([id, record, presentation, version, state, updated, payload]) => {
    const run = JSON.parse(payload);
    if (
      ids.has(id) ||
      run.id !== id ||
      run.expedienteId !== record ||
      run.presentationId !== presentation ||
      run.expedienteVersion !== Number(version) ||
      run.state !== state ||
      run.updatedAt !== updated ||
      ![
        'Pendiente',
        'Procesando',
        'Completada',
        'Fallida',
        'No ejecutada por configuración',
      ].includes(state) ||
      !Array.isArray(run.results) ||
      (run.interpretations !== undefined && !validInterpretations(run.interpretations)) ||
      (run.reusedInterpretations !== undefined &&
        (!Array.isArray(run.reusedInterpretations) ||
          run.reusedInterpretations.length > 30 ||
          run.reusedInterpretations.some(
            (r) =>
              !r ||
              typeof r.sourceRunId !== 'string' ||
              typeof r.evidenceId !== 'string' ||
              typeof r.requirementId !== 'string' ||
              typeof r.slotId !== 'string' ||
              !/^[a-f0-9]{64}$/.test(r.hash) ||
              typeof r.responseId !== 'string' ||
              'extraction' in r ||
              'usage' in r,
          ))) ||
      (run.preparations !== undefined &&
        (!Array.isArray(run.preparations) ||
          run.preparations.some(
            (p) =>
              !p ||
              p.requirementId !== 'PEMP-EQ-II-02' ||
              p.slotId !== 'manual' ||
              !['completed', 'failed'].includes(p.state) ||
              typeof p.evidenceId !== 'string' ||
              !Array.isArray(p.pages) ||
              p.pages.length < 1 ||
              p.pages.length > 2 ||
              p.pages.some((n, i) => n !== i + 1) ||
              !Number.isFinite(Date.parse(p.startedAt)) ||
              !Number.isFinite(Date.parse(p.finishedAt)) ||
              (p.method !== undefined && !['pdf-lib', 'unpdf-render'].includes(p.method)) ||
              (p.state === 'failed' &&
                ![
                  'PASSWORD_REQUIRED',
                  'INVALID_PDF_STRUCTURE',
                  'PAGE_EXTRACTION_UNSUPPORTED',
                  'PDF_LIBRARY_ERROR',
                  'PROCESSING_DEPENDENCY_UNAVAILABLE',
                ].includes(p.errorCode)) ||
              !/^[a-f0-9]{64}$/.test(p.sourceHash) ||
              'bytes' in p ||
              'base64' in p,
          ))) ||
      (run.deterministicChecks !== undefined &&
        !validDeterministicChecks(run.deterministicChecks)) ||
      (state === 'Completada') !== !!run.outcome ||
      !run.provider ||
      typeof run.provider.simulated !== 'boolean' ||
      !run.commandId ||
      (run.outcome && !altinaResults.includes(run.outcome)) ||
      run.results.some(
        (r) =>
          !altinaResults.includes(r.outcome) ||
          !Array.isArray(r.findings) ||
          r.findings.some((f) => typeof f !== 'string') ||
          !Array.isArray(r.evidence) ||
          (r.parts !== undefined &&
            (!Array.isArray(r.parts) ||
              new Set(r.parts.map((p) => p?.slotId)).size !== r.parts.length ||
              r.parts.some(
                (p) =>
                  !p ||
                  typeof p.slotId !== 'string' ||
                  typeof p.label !== 'string' ||
                  !altinaResults.includes(p.outcome) ||
                  !Array.isArray(p.findings) ||
                  p.findings.some((f) => typeof f !== 'string') ||
                  (p.action !== undefined && typeof p.action !== 'string'),
              ))),
      )
    )
      throw new Error('Registro Altina no válido.');
    ids.add(id);
    return run;
  });
}
export function putAltina(data, run, cell) {
  const json = JSON.stringify(run),
    chunks = [];
  for (let start = 0; start < json.length;) {
    let end = Math.min(start + 40000, json.length);
    if (
      end < json.length &&
      /[\uD800-\uDBFF]/.test(json[end - 1]) &&
      /[\uDC00-\uDFFF]/.test(json[end])
    )
      end--;
    chunks.push(json.slice(start, end));
    start = end;
  }
  if (chunks.length > 16)
    throw new Error('La traza Altina supera el presupuesto de almacenamiento.');
  data.TEA_Altina = [
    ...data.TEA_Altina.filter((r) => r[0] !== run.id && !r[0].startsWith(run.id + '~')),
    ...chunks.map((chunk, i) => [
      chunks.length === 1 ? run.id : `${run.id}~${String(i).padStart(3, '0')}`,
      run.expedienteId,
      run.presentationId,
      String(run.expedienteVersion),
      run.state,
      run.updatedAt,
      chunks.length === 1 ? cell(run) : chunk,
    ]),
  ];
}
/** Simulates structured observations; it never claims to have read the uploaded bytes. */
export class MockAltinaProvider {
  id = 'mock';
  simulated = true;
  constructor({
    scenario = process.env.ALTINA_MOCK_SCENARIO ?? 'conforme',
    delayMs = Number(process.env.ALTINA_MOCK_DELAY_MS ?? 750),
  } = {}) {
    if (
      !['conforme', 'observaciones', 'subsanacion', 'insuficiente', 'falla', 'timeout'].includes(
        scenario,
      )
    )
      throw new Error('Escenario Mock Altina no válido.');
    this.scenario = scenario;
    this.delayMs = Math.max(0, delayMs);
  }
  async inspect({ snapshot, evidence }, signal) {
    if (this.scenario === 'timeout') await delay(2147483647, undefined, { signal });
    await delay(this.delayMs, undefined, { signal });
    if (this.scenario === 'falla') throw new Error('MOCK_FAILURE');
    return evidence.map((e) => ({
      evidenceId: e.archivoId,
      legible: this.scenario === 'insuficiente' ? null : true,
      matchesDocumentType: true,
      brand: snapshot.data.brand === 'Otro' ? snapshot.data.brandOther : snapshot.data.brand,
      model: snapshot.data.model,
      serial: this.scenario === 'subsanacion' ? 'SERIE-SIMULADA-NO-COINCIDE' : snapshot.data.serial,
      showsPhysicalManual: true,
      showsManualOnEquipment: true,
      showsPempBasket: true,
      showsAccess: true,
      showsDoor: this.scenario === 'subsanacion' ? false : true,
      ...(this.scenario === 'observaciones'
        ? {
            hasObservations: true,
            advisory: 'Hallazgo simulado: revisar la identificación documental con el solicitante.',
          }
        : {}),
      analyzed: false,
    }));
  }
}
/** One in-process executor. All persistence goes through the repository's existing writer. */
export function createAltinaExecutor(
  repository,
  provider,
  {
    timeoutMs = Number(process.env.ALTINA_TIMEOUT_MS ?? 30000),
    intervalMs = 5000,
    onError = () => {},
  } = {},
) {
  let session,
    working = false,
    stopped = false,
    recovered = false,
    requested = false;
  const tick = async () => {
    if (working || stopped || !session || !requested) return;
    requested = false;
    working = true;
    try {
      await repository.recoverAltina(session, recovered ? timeoutMs + 5000 : 0);
      recovered = true;
      let job;
      while (!stopped && (job = await repository.claimAltina(session))) {
        if (job.skipped) continue;
        const { run, snapshot: storedSnapshot } = job;
        const snapshot = {
          ...storedSnapshot,
          requirementsVersion: run.requirementsVersion,
          priorFacts: {},
        };
        const evaluators = activeAltinaEvaluators(snapshot);
        const controller = new AbortController();
        const interpretations = [];
        const preparations = [];
        const reusedInterpretations = [];
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        timeout.unref?.();
        try {
          const results = [];
          const prepared = await prepareDeterministicEvidence(
            { ...snapshot, expedienteId: run.expedienteId },
            evaluators,
            (id) => repository.readAltinaEvidence(session, run.id, id),
            controller.signal,
          );
          controller.signal.throwIfAborted();
          await repository.updateAltina(session, run.id, {
            deterministicVersion: DETERMINISTIC_VERSION,
            deterministicChecks: prepared.checks,
          });
          for (const evaluator of evaluators) {
            if (controller.signal.aborted) throw new Error('TIMEOUT');
            await repository.updateAltina(session, run.id, {
              activeRequirement: evaluator.requirementId,
              results,
            });
            const separate =
              evaluator.evidenceSlots.length > 1 &&
              snapshot.responses[evaluator.requirementId]?.answer === 'Cumple';
            let result = separate
              ? undefined
              : (deterministicAltinaResult(evaluator, snapshot) ??
                deterministicRequirementResult(evaluator, prepared.checks));
            let providerInvoked = false;
            if (!result) {
              const evidence = evaluatorEvidence(evaluator, snapshot);
              const pending = evidence.filter((e) =>
                prepared.checks.some((c) => c.evidenceId === e.archivoId && c.requiresAI),
              );
              providerInvoked = pending.length > 0;
              // Abort races even a future provider which does not honor its signal promptly.
              const assessments = pending.length
                ? await Promise.race([
                    provider.inspect(
                      {
                        evaluator,
                        previousInterpretations: job.previousInterpretations ?? [],
                        onReuse: async (reference) => {
                          controller.signal.throwIfAborted();
                          reusedInterpretations.push(reference);
                          await repository.updateAltina(session, run.id, { reusedInterpretations });
                        },
                        snapshot,
                        evidence: pending,
                        readEvidence: (id) => repository.readAltinaEvidence(session, run.id, id),
                        onInterpretation: async (interpretation) => {
                          controller.signal.throwIfAborted();
                          if (
                            interpretations.some((i) => i.evidenceId === interpretation.evidenceId)
                          )
                            throw new Error('DUPLICATE_INTERPRETATION');
                          interpretations.push(interpretation);
                          await repository.updateAltina(session, run.id, {
                            interpretations,
                            consumption: interpretationConsumption(interpretations),
                          });
                        },
                        onPreparation: async (preparation) => {
                          controller.signal.throwIfAborted();
                          preparations.push(preparation);
                          await repository.updateAltina(session, run.id, { preparations });
                        },
                      },
                      controller.signal,
                    ),
                    new Promise((_, reject) =>
                      controller.signal.addEventListener(
                        'abort',
                        () => reject(new Error('TIMEOUT')),
                        {
                          once: true,
                        },
                      ),
                    ),
                  ])
                : [];
              const merged = evidence
                .map(
                  (e) =>
                    assessments.find((a) => a.evidenceId === e.archivoId) ??
                    prepared.assessments.find((a) => a.evidenceId === e.archivoId) ?? {
                      evidenceId: e.archivoId,
                      legible: null,
                      matchesDocumentType: null,
                      analyzed: false,
                    },
                )
                .filter(Boolean)
                .map((assessment) => {
                  const exact = prepared.assessments.find(
                    (a) => a.evidenceId === assessment.evidenceId,
                  );
                  const check = prepared.checks.find(
                    (c) => c.evidenceId === assessment?.evidenceId,
                  );
                  if (check?.blockingOutcome)
                    return {
                      evidenceId: check.evidenceId,
                      legible: null,
                      matchesDocumentType: null,
                      analyzed: false,
                      hash: check.sha256,
                      evidenceIssue: {
                        outcome: check.blockingOutcome,
                        message:
                          check.signals.find((s) => s.code !== 'DUPLICATE_EVIDENCE')?.message ??
                          'La evidencia no puede procesarse.',
                      },
                    };
                  if (!exact) return { ...assessment, simulated: provider.simulated };
                  const trusted = Object.fromEntries(
                    [
                      'brand',
                      'model',
                      'models',
                      'serial',
                      'inspectedOn',
                      'inspectionDateAmbiguous',
                      'issuedOn',
                      'expiresOn',
                      'hash',
                      'quantities',
                      'serialRange',
                      'rangeAmbiguous',
                    ]
                      .filter((k) => exact[k] !== undefined)
                      .map((k) => [k, exact[k]]),
                  );
                  return {
                    ...assessment,
                    ...trusted,
                    ...(exact.model && !exact.models ? { models: [exact.model] } : {}),
                    simulated: provider.simulated,
                  };
                });
              for (const e of evidence) {
                const a = merged.find((a) => a.evidenceId === e.archivoId);
                if (a?.facts && a.legible === true) snapshot.priorFacts[e.slotId] = a.facts;
              }
              result = evaluator.evaluate(
                snapshot,
                evidence,
                merged,
                new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()),
              );
            }
            result.requiresAI = providerInvoked && provider.simulated;
            result.findings = [...new Set(result.findings)];
            results.push(result);
            await repository.updateAltina(session, run.id, { results });
          }
          await repository.updateAltina(session, run.id, {
            state: 'Completada',
            outcome: aggregateAltina(results),
            results,
            activeRequirement: undefined,
            finishedAt: new Date().toISOString(),
          });
        } catch (error) {
          await repository
            .updateAltina(session, run.id, {
              state: 'Fallida',
              outcome: null,
              activeRequirement: undefined,
              finishedAt: new Date().toISOString(),
              error: {
                code: controller.signal.aborted
                  ? 'TIMEOUT'
                  : error instanceof AltinaOpenAIError
                    ? error.code
                    : 'PROVIDER_ERROR',
                message:
                  error?.code === 'OPENAI_MANUAL_PREPARATION'
                    ? 'Altina no pudo completar el análisis del manual por un problema de procesamiento. Puedes reintentar o continuar a revisión humana.'
                    : controller.signal.aborted
                      ? 'Se agotó el tiempo de prevalidación.'
                      : 'El proveedor no pudo completar la prevalidación.',
              },
            })
            .catch((error) => {
              requested = true;
              onError(error);
            });
        } finally {
          clearTimeout(timeout);
          controller.abort();
        }
      }
    } catch (error) {
      requested = true;
      onError(error);
    } finally {
      working = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  return {
    wake(owner, work = false) {
      if (owner !== session || work || !recovered) requested = true;
      session = owner;
      void tick();
    },
    stop() {
      stopped = true;
      clearInterval(timer);
    },
    tick,
  };
}

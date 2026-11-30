import type {
  Accreditation,
  AccreditationType,
  DataFields,
  RequirementResponse,
} from '../domain/models';
import { requirementsFor } from '../domain/requirements.ts';
import { evidenceSlots, fileError, summary } from '../domain/rules.ts';
import { canEditDossier } from '../domain/reviewWorkflow.ts';
import { findDuplicate } from '../domain/identity.ts';
import type { AccreditationStore, SessionDocumentStorage } from './contracts';

/** Application operations consume ports; provider replacement is isolated to composition. */
export function createAccreditationService(dependencies: {
  store: AccreditationStore;
  storage: SessionDocumentStorage;
}) {
  const { store: repository, storage } = dependencies;
  function createDraft(type: AccreditationType) {
    const version = requirementsFor(type);
    const now = new Date().toISOString();
    const a: Accreditation = {
      id: crypto.randomUUID(),
      type,
      requirementsVersion: version.id,
      requirementsSnapshot: structuredClone(version.requirements),
      data:
        type === 'pemp-operator'
          ? { registeredOn: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }) }
          : {},
      responses: {},
      evidence: [],
      status: 'Borrador',
      version: 1,
      createdAt: now,
      updatedAt: now,
      reviews: [],
      observations: [],
      documents: [],
      history: [
        {
          id: crypto.randomUUID(),
          at: now,
          actor: 'Solicitante local sin autenticar',
          action: 'Creación temporal',
          version: 1,
        },
      ],
    };
    repository.save(a);
    return a;
  }
  function updateRecord(
    id: string,
    action: string,
    update: (a: Accreditation) => Accreditation,
    contentChange = true,
  ) {
    const old = repository.get(id);
    if (!old) throw new Error('El expediente no existe en esta sesión.');
    if (old.workflow && !canEditDossier(old))
      throw new Error('El expediente presentado está bloqueado para edición.');
    const next = update(structuredClone(old));
    if (next.requirementsSnapshot.some((r) => r.personalSystem)) {
      if (
        old.data.group !== next.data.group ||
        old.data.pempType !== next.data.pempType ||
        old.responses['PEMP-EQ-II-06A']?.extra !== next.responses['PEMP-EQ-II-06A']?.extra
      ) {
        const system = next.responses['PEMP-EQ-IV-15'];
        if (system)
          next.responses['PEMP-EQ-IV-15'] = {
            ...system,
            systemConfiguration: undefined,
            exposedEdge: undefined,
            declarationAccepted: false,
          };
      }
      next.evidence = next.evidence.map((e) => {
        const r = next.requirementsSnapshot.find((r) => r.id === e.requisitoId);
        return r && !evidenceSlots(r, next.responses[r.id], next).some((s) => s.id === e.slotId)
          ? { ...e, archived: true }
          : e;
      });
    }
    next.updatedAt = new Date().toISOString();
    if (contentChange && old.status !== 'Borrador' && !old.workflow) {
      next.submittedSnapshots = [
        ...(old.submittedSnapshots ?? []),
        {
          version: old.version,
          capturedAt: next.updatedAt,
          data: structuredClone(old.data),
          responses: structuredClone(old.responses),
          evidence: structuredClone(old.evidence),
        },
      ];
    }
    const changedResponses = Object.keys(next.responses).filter(
      (key) => JSON.stringify(old.responses[key]) !== JSON.stringify(next.responses[key]),
    );
    next.version = old.version + (contentChange ? 1 : 0);
    storage.synchronizeMetadata(next.evidence);
    next.history.push({
      id: crypto.randomUUID(),
      at: next.updatedAt,
      actor: next.data.registrant || next.data.name || 'Solicitante local sin autenticar',
      action,
      detail: changedResponses.length
        ? JSON.stringify(
            changedResponses.map((requirementId) => ({
              requirementId,
              previous: old.responses[requirementId] ?? null,
              current: next.responses[requirementId],
            })),
          )
        : undefined,
      version: next.version,
    });
    repository.save(next);
    return next;
  }
  const updateData = (id: string, data: DataFields) =>
    updateRecord(id, 'Modificación de datos', (a) => ({ ...a, data }));
  function updateResponse(id: string, requirementId: string, response: RequirementResponse) {
    return updateRecord(id, `Respuesta actualizada: ${requirementId}`, (a) => {
      const previous = a.responses[requirementId];
      if (previous?.answer !== response.answer) {
        a.evidence = a.evidence.map((e) =>
          e.requisitoId === requirementId ? { ...e, archived: true } : e,
        );
      }
      a.responses[requirementId] = {
        ...response,
        declaredBy: a.data.registrant || a.data.name || 'Solicitante local sin autenticar',
        declaredAt: new Date().toISOString(),
        expedienteId: id,
      };
      return a;
    });
  }
  async function performAttachEvidence(id: string, rid: string, slotId: string, file: File) {
    const record = repository.get(id);
    if (!record) throw new Error('El expediente no existe en esta sesión.');
    const requirement = record.requirementsSnapshot.find((r) => r.id === rid);
    const slot =
      requirement &&
      evidenceSlots(requirement, record.responses[rid], record).find((s) => s.id === slotId);
    if (!slot) throw new Error('La evidencia no corresponde a la respuesta actual del requisito.');
    const error = fileError(file, slot.format, { requirementId: rid, slotId });
    if (error) throw new Error(error);
    const expectedResponse = JSON.stringify(record.responses[rid]);
    const old = record.evidence.filter((e) => e.requisitoId === rid && e.slotId === slotId);
    const evidence = await storage.upload(file, {
      expedienteId: id,
      requisitoId: rid,
      slotId,
      uploadedBy: record.data.registrant || record.data.name || 'Solicitante local sin autenticar',
      uploadedAt: new Date().toISOString(),
      version: Math.max(0, ...old.map((e) => e.version)) + 1,
      archived: false,
    });
    const latest = repository.get(id);
    if (
      !latest ||
      JSON.stringify(latest.responses[rid]) !== expectedResponse ||
      latest.requirementsVersion !== record.requirementsVersion ||
      !evidenceSlots(requirement, latest.responses[rid], latest).some((s) => s.id === slotId)
    ) {
      await storage.remove(evidence.archivoId);
      throw new Error('La respuesta cambió durante la carga. Vuelve a seleccionar el archivo.');
    }
    evidence.version =
      Math.max(
        0,
        ...latest.evidence
          .filter((e) => e.requisitoId === rid && e.slotId === slotId)
          .map((e) => e.version),
      ) + 1;
    updateRecord(id, `Evidencia adjunta: ${rid}/${slotId}`, (a) => ({
      ...a,
      ...(a.type === 'pemp-operator' && a.responses[rid]?.answer === 'No cumple'
        ? { responses: { ...a.responses, [rid]: { ...a.responses[rid], answer: undefined } } }
        : {}),
      evidence: [
        ...a.evidence.map((e) =>
          e.requisitoId === rid && e.slotId === slotId ? { ...e, archived: true } : e,
        ),
        evidence,
      ],
    }));
  }
  const pendingAttachments = new Map<string, Set<Promise<void>>>();
  function attachEvidence(id: string, rid: string, slotId: string, file: File) {
    const tasks = pendingAttachments.get(id) ?? new Set<Promise<void>>();
    pendingAttachments.set(id, tasks);
    const task = performAttachEvidence(id, rid, slotId, file);
    tasks.add(task);
    void task.then(
      () => tasks.delete(task),
      () => tasks.delete(task),
    );
    return task;
  }
  async function waitForAttachments(id: string) {
    while (pendingAttachments.get(id)?.size) await Promise.all([...pendingAttachments.get(id)!]);
  }
  async function removeEvidence(id: string, fileId: string) {
    const record = repository.get(id);
    if (!record) throw new Error('El expediente no existe en esta sesión.');
    if (!record.evidence.some((e) => e.archivoId === fileId))
      throw new Error('La evidencia no pertenece a este expediente.');
    if (record.status === 'Borrador') await storage.remove(fileId);
    updateRecord(id, 'Eliminación lógica de evidencia', (a) => ({
      ...a,
      evidence: a.evidence.map((e) => (e.archivoId === fileId ? { ...e, archived: true } : e)),
    }));
  }
  function listRelations(id: string) {
    return repository.listRelations(id);
  }
  function relate(equipmentId: string, operatorId: string) {
    if (
      repository.get(equipmentId)?.type !== 'pemp-equipment' ||
      repository.get(operatorId)?.type !== 'pemp-operator'
    )
      throw new Error('Relación inválida.');
    if (repository.listRelations(equipmentId).some((r) => r.operatorId === operatorId)) return;
    repository.addRelation({
      id: crypto.randomUUID(),
      equipmentId,
      operatorId,
      createdAt: new Date().toISOString(),
    });
    updateRecord(equipmentId, 'Relación temporal con operador', (a) => a, false);
    updateRecord(operatorId, 'Relación temporal con equipo', (a) => a, false);
  }

  function saveDraft(id: string) {
    return updateRecord(id, 'Borrador conservado en sesión', (a) => a, false);
  }
  function finalizeLocalReview(id: string) {
    const record = repository.get(id);
    if (!record) throw new Error('El expediente no existe en esta sesión.');
    if (
      summary(record).errors.length ||
      (record.type === 'pemp-operator' && findDuplicate(record, repository.list()))
    )
      throw new Error('Completa los campos y evidencias indicados antes de continuar.');
    return updateRecord(id, 'Revisión local finalizada — sin envío ni aprobación', (a) => a, false);
  }
  return {
    discardTemporaryDraft(id: string) {
      const record = repository.get(id);
      if (
        !record ||
        record.status !== 'Borrador' ||
        record.workflow ||
        record.code ||
        record.evidence.some((e) => e.externalFileId) ||
        repository.listRelations(id).length
      )
        return;
      for (const e of record.evidence) void storage.remove(e.archivoId);
      repository.remove?.(id);
    },
    createDraft,
    updateData,
    updateResponse,
    attachEvidence,
    waitForAttachments,
    removeEvidence,
    listRelations,
    relate,
    saveDraft,
    finalizeLocalReview,
    duplicate: (record: Accreditation) => findDuplicate(record, repository.list()),
    getSnapshot: repository.list,
    subscribe: repository.subscribe,
    getRecord: repository.get,
    recordDraftDocument: (id: string, metadata: import('../domain/models').AccreditationDocument) =>
      updateRecord(
        id,
        'Generación de borrador PDF',
        (a) => ({ ...a, documents: [...a.documents, metadata] }),
        false,
      ),
    // Kept for internal commands/tests; UI uses named operations above.
    updateRecord,
  };
}

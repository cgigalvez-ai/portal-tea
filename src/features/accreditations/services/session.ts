import { createAccreditationService } from './application.ts';
import { createMemoryInfrastructure } from './memory.ts';
import { createDocumentGenerationService } from './documents.ts';
import { createPersistenceController, browserPersistenceApi } from './persistence.ts';
import { canEditDossier } from '../domain/reviewWorkflow.ts';
import { readWizardSession, updateWizardSession } from './wizardSession.ts';
import { authorization, remoteRepository, reviewService } from './unavailable.ts';

// Composition root for the feature. UI imports application operations, never concrete adapters.
const infrastructure = createMemoryInfrastructure();
export const store = infrastructure.store;
export const storage = infrastructure.storage;
export const accreditationService = createAccreditationService(infrastructure);
export const persistence = createPersistenceController({
  ...infrastructure,
  api: browserPersistenceApi,
  readWizard: readWizardSession,
  restoreWizard: updateWizardSession,
});
export const altinaAgent = persistence.altina;
export const documents = createDocumentGenerationService(authorization);
export { authorization, remoteRepository, reviewService };
export const {
  createDraft,
  discardTemporaryDraft,
  updateData,
  updateResponse,
  attachEvidence,
  waitForAttachments,
  removeEvidence,
  listRelations,
  relate,
  duplicate,
  finalizeLocalReview,
  getSnapshot,
  subscribe,
  getRecord,
  updateRecord,
} = accreditationService;

export async function generateDraftDocument(id: string) {
  const record = getRecord(id);
  if (!record) throw new Error('El expediente no existe en esta sesión.');
  const result = await documents.generate(structuredClone(record), false);
  // Never attach a PDF generated for an old version to a modified dossier.
  if (getRecord(id)?.version !== record.version)
    throw new Error(
      'El expediente cambió durante la generación del documento. Vuelve a intentarlo.',
    );
  if (canEditDossier(record)) accreditationService.recordDraftDocument(id, result.metadata);
  return {
    ...result,
    filename: `BORRADOR-${record.type === 'pemp-equipment' ? 'EQUIPO' : 'OPERADOR'}-${record.id.slice(0, 8)}.pdf`,
  };
}

export async function saveDraft(id: string) {
  if (persistence.isReviewing(id)) throw new Error('Espera a que termine la acción de revisión.');
  await waitForAttachments(id);
  accreditationService.saveDraft(id);
  return persistence.save(id);
}

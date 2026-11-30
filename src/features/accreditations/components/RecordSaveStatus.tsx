import type { Accreditation } from '../domain/models';
import { canEditDossier } from '../domain/reviewWorkflow';
import { persistence } from '../services/session';
import { usePersistenceStatus } from './usePersistenceStatus';
export function RecordSaveStatus({ record }: { record: Accreditation }) {
  const status = usePersistenceStatus();
  const saved = persistence.isRecordSaved(record.id);
  const snapshot = record.submittedSnapshots?.at(-1);
  const submitted = !canEditDossier(record) && snapshot?.version === record.version;
  return (
    <p className="acc-notice" role="status">
      {submitted
        ? `Presentación enviada · versión ${snapshot.version} · ${snapshot.evidence.filter((e) => !e.archived).length} archivos incluidos.`
        : saved
          ? record.status === 'Observado'
            ? 'Cambios guardados en Google. Pendiente de enviar correcciones.'
            : 'Borrador guardado en Google. Pendiente de envío a evaluación.'
          : status.phase === 'local'
            ? 'Cambios solo en esta sesión. Conecta Google para guardarlos.'
            : 'Hay cambios pendientes de guardar. Guardar borrador los conserva; enviar los presenta para evaluación.'}
    </p>
  );
}

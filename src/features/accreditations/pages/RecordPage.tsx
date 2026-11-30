import { CorrectionWorkspace } from '../components/CorrectionWorkspace';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { AccreditationType } from '../domain/models';
import { createDraft, persistence } from '../services/session';
import { usePersistenceStatus } from '../components/usePersistenceStatus';
import { useAccreditations } from '../components/useAccreditations';
import { RecordWizard } from '../components/RecordWizard';
import { PersistenceNotice } from '../components/PersistenceBoundary';
import { RecordHeader } from '../components/RecordHeader';
import { RecordDetail } from '../components/RecordDetail';
import { canEditDossier } from '../domain/reviewWorkflow';
import { recordPath } from '../domain/display';
import { SubmissionToast } from '../components/SubmissionFeedback';
import { AccreditationProgress } from '../components/AccreditationProgress';
export function NewRecordPage({ type }: { type: AccreditationType }) {
  const navigate = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    // Creating a draft is an intentional route entry, never a render side effect.
    // The guard also prevents duplicate drafts during StrictMode effect replay.
    if (started.current) return;
    started.current = true;
    const record = createDraft(type);
    void navigate(`${recordPath(type)}/${record.id}?editar=1`, { replace: true });
  }, [navigate, type]);
  return (
    <div className="page acc-page" role="status">
      Abriendo formulario de acreditación…
    </div>
  );
}

export function RecordPage({ type }: { type: AccreditationType }) {
  usePersistenceStatus();
  const { id } = useParams();
  const records = useAccreditations();
  const record = records.find((a) => a.id === id && a.type === type);
  const [query] = useSearchParams();
  const [message, setMessage] = useState('');
  if (!record)
    return (
      <div className="page acc-page">
        <h1>Expediente no disponible</h1>
        <p className="page-description">
          No está disponible en los datos cargados. Comprueba que abriste el portal con la cuenta de
          Google correcta.
        </p>
        <Link className="text-link" to={recordPath(type)}>
          Volver al listado
        </Link>
      </div>
    );
  return (
    <div className="page acc-page">
      <RecordHeader
        record={record}
        editing={query.get('editar') === '1' && canEditDossier(record)}
      />
      <PersistenceNotice />
      <AccreditationProgress key={record.id} id={record.id} />
      {persistence.isReviewing(record.id) && (
        <p className="acc-notice" role="status">
          Registrando acción documental. Espera a que termine la operación con Google.
        </p>
      )}
      <div
        inert={
          persistence.isReviewing(record.id) ||
          persistence.certificateState(record.id) === 'uncertain' ||
          persistence.certificateState(record.id) === 'checking'
        }
        aria-busy={persistence.isReviewing(record.id)}
      >
        {query.get('editar') === '1' && canEditDossier(record) ? (
          <>
            <div className="acc-actions">
              <Link className="button secondary" to={recordPath(type)}>
                Volver al listado
              </Link>
            </div>
            {record.observations.some((o) => !o.resolved) ? (
              <CorrectionWorkspace record={record} setMessage={setMessage} />
            ) : (
              <RecordWizard
                record={record}
                onPresented={() =>
                  setMessage(
                    type === 'pemp-equipment'
                      ? 'Registro enviado correctamente a evaluación.'
                      : 'Registro enviado correctamente a revisión documental.',
                  )
                }
              />
            )}
          </>
        ) : (
          <RecordDetail record={record} message={message} setMessage={setMessage} />
        )}
      </div>
      {[
        'Registro enviado correctamente a revisión documental.',
        'Registro enviado correctamente a evaluación.',
      ].includes(message) && <SubmissionToast message={message} onClose={() => setMessage('')} />}
    </div>
  );
}

import { CorrectionWorkspace } from './CorrectionWorkspace';
import { ReviewerWorkspace } from './ReviewerWorkspace';
import { requirementTitle } from '../domain/requirements';
import { altinaAllowsHumanReview, currentAltinaRun } from '../domain/altina';
import { altinaAgent } from '../services/session';
import { useState } from 'react';
import { Link } from 'react-router';
import { recordPath } from '../domain/display';
import type { Accreditation } from '../domain/models';
import { canEditDossier } from '../domain/reviewWorkflow';
import { usePersistenceStatus } from './usePersistenceStatus';
import { usePilotActions } from './usePilotActions';
const reviewViews = new Map<string, 'registrant' | 'reviewer'>();
export function PilotReviewPanel({
  record,
  setMessage,
}: {
  record: Accreditation;
  setMessage: (message: string) => void;
}) {
  const { actor } = usePersistenceStatus();

  const { busy, feedback, run } = usePilotActions(record, setMessage);
  const [view, changeView] = useState<'registrant' | 'reviewer'>(
    () => reviewViews.get(record.id) ?? 'registrant',
  );
  const setView = (next: 'registrant' | 'reviewer') => {
    reviewViews.set(record.id, next);
    changeView(next);
  };
  const canReview = !!actor?.canReviewPilot;
  const submitter = actor?.subject === record.workflow?.submittedBy.subject;
  const observed =
    record.status === 'Observado' ||
    (record.status === 'Borrador' &&
      !!record.workflow?.altinaRunId &&
      record.observations.some((o) => !o.resolved));
  const reviewing = record.status === 'En revisión humana';
  const rejected = record.status === 'Rechazado';
  const equipment = record.type === 'pemp-equipment';
  const readyForHuman = altinaAllowsHumanReview(
    record,
    currentAltinaRun(record, altinaAgent.runs(record.id)),
  );
  const currentRun = currentAltinaRun(record, altinaAgent.runs(record.id));
  const altinaOwnsPresentation =
    record.status === 'En prevalidación' &&
    !!currentRun &&
    ['Pendiente', 'Procesando', 'Completada', 'Fallida'].includes(currentRun.state);
  if (!actor)
    return (
      <>
        {' '}
        {canEditDossier(record) && (
          <Link className="button primary" to={`${recordPath(record.type)}/${record.id}?editar=1`}>
            Completar requisitos
          </Link>
        )}
        <p className="acc-notice">
          Vuelve a conectar Google para identificar quién presenta o revisa. Las acciones
          documentales requieren identidad verificada.
        </p>
      </>
    );
  return (
    <>
      {canReview && (
        <nav className="acc-tabs" aria-label="Vista del expediente">
          <button
            aria-current={view === 'registrant' ? 'page' : undefined}
            onClick={() => setView('registrant')}
          >
            Registrante
          </button>
          <button
            aria-current={view === 'reviewer' ? 'page' : undefined}
            disabled={busy}
            onClick={() => {
              setView('reviewer');
            }}
          >
            Revisor
          </button>
        </nav>
      )}
      {!altinaOwnsPresentation && (
        <div className="acc-review-banner">
          <span className="eyebrow">
            {view === 'reviewer' ? 'REVISIÓN DOCUMENTAL' : 'TU EXPEDIENTE'}
          </span>
          <h3>
            {record.status === 'Acreditado'
              ? 'Acreditación registrada'
              : rejected
                ? 'Expediente rechazado'
                : record.status === 'Borrador'
                  ? 'Completa y envía tu expediente'
                  : observed
                    ? view === 'reviewer'
                      ? 'Esperando subsanación del registrante'
                      : 'Corrige las observaciones y vuelve a enviar'
                    : reviewing
                      ? view === 'reviewer'
                        ? 'Valida los requisitos y las subsanaciones'
                        : 'Tu expediente está en revisión humana'
                      : record.status === 'Conforme documentalmente'
                        ? 'Revisión documental conforme'
                        : equipment
                          ? readyForHuman
                            ? 'Disponible para revisión humana'
                            : 'Prevalidación de Altina'
                          : readyForHuman
                            ? 'Disponible para revisión humana'
                            : 'Prevalidación de Altina'}
          </h3>
          <p>
            {record.status === 'Acreditado'
              ? 'La aprobación humana y el certificado están registrados. El expediente acreditado es de solo lectura.'
              : rejected
                ? 'La revisión finalizó con rechazo. Consulta el motivo registrado a continuación.'
                : observed
                  ? view === 'reviewer'
                    ? 'El expediente está habilitado para que el registrante corrija y reenvíe.'
                    : 'Corrige el requisito y sus adjuntos en esta misma vista. Después pulsa Enviar correcciones.'
                  : record.status === 'Borrador'
                    ? 'Completa los requisitos. En el último paso encontrarás el botón de envío.'
                    : record.status === 'Conforme documentalmente'
                      ? 'El revisor dio conformidad documental en el piloto. No se ha emitido una acreditación oficial.'
                      : equipment && !reviewing
                        ? readyForHuman
                          ? 'El revisor autorizado puede iniciar la revisión. La presentación permanece de solo lectura.'
                          : 'Consulta el resultado de Altina y las opciones disponibles para continuar.'
                        : 'La presentación conserva los datos y archivos enviados. La edición se habilita si el revisor solicita correcciones.'}
          </p>
        </div>
      )}
      {!equipment && (
        <p className="acc-meta">
          La acreditación del operador requiere revisión humana y equipos asociados acreditados
          vigentes.
        </p>
      )}
      {rejected && (
        <p className="acc-notice">
          <strong>Motivo del rechazo: </strong>
          {record.workflow?.events
            .filter((e) => e.command.action === 'rechazar')
            .map((e) => ('text' in e.command ? e.command.text : ''))
            .at(-1)}
        </p>
      )}
      {view === 'registrant' && canEditDossier(record) && !observed && (
        <Link className="button primary" to={`${recordPath(record.type)}/${record.id}?editar=1`}>
          {observed ? 'Corregir datos y evidencias' : 'Completar requisitos y enviar'}
        </Link>
      )}
      {view === 'reviewer' && canReview && (
        <>
          <p className="acc-meta">
            Revisor: {actor.name}.{' '}
            {actor.allowSelfReviewPilot
              ? 'Autorrevisión permitida solo para este piloto; cada acción queda registrada.'
              : ''}
          </p>
          {observed && (
            <p className="acc-notice">
              Espera a que el registrante corrija y reenvíe el expediente. Después podrás validar
              las correcciones.
            </p>
          )}
          <div className="acc-actions">
            {canReview &&
              readyForHuman &&
              ['Presentado', 'Subsanación presentada', 'Conforme documentalmente'].includes(
                record.status,
              ) && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void run({ action: 'iniciar-revision' })}
                >
                  {busy
                    ? 'Iniciando revisión…'
                    : equipment
                      ? 'INICIAR REVISIÓN'
                      : 'INICIAR REVISIÓN'}
                </button>
              )}
          </div>
          <ReviewerWorkspace
            record={record}
            busy={busy}
            run={run}
            feedback={feedback}
            setMessage={setMessage}
          />
        </>
      )}
      {view !== 'reviewer' && record.observations.length > 0 && !observed && (
        <details className="acc-review-data">
          <summary>Historial de observaciones ({record.observations.length})</summary>
          {record.observations.map((o) => (
            <article key={o.id}>
              <h4>
                {o.requirementId
                  ? requirementTitle(
                      record.requirementsSnapshot.find((r) => r.id === o.requirementId) ?? {
                        id: o.requirementId,
                        title: 'Requisito',
                      },
                    )
                  : 'Observación general'}
              </h4>
              <p>{o.text}</p>
              <p>{o.resolved ? 'Resuelta por el revisor' : 'Pendiente de resolución'}</p>
            </article>
          ))}
        </details>
      )}
      {view === 'registrant' && observed && submitter && (
        <CorrectionWorkspace record={record} setMessage={setMessage} />
      )}
    </>
  );
}

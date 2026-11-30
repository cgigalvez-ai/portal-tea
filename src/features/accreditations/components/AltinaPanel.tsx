import { altinaProgress } from './altinaProgress';
import { useNavigate } from 'react-router';
import type { Accreditation } from '../domain/models';
import { altinaAllowsHumanReview } from '../domain/altina';
import { activeAltinaEvaluators } from '../domain/altinaEvaluators';
import { requirementTitle } from '../domain/requirements';
import { recordPath } from '../domain/display';
import { useAltina } from './useAltina';
import { usePilotActions } from './usePilotActions';
import { usePersistenceStatus } from './usePersistenceStatus';
export function AltinaPanel({
  record,
  setMessage,
}: {
  record: Accreditation;
  setMessage: (s: string) => void;
}) {
  const { runs, current: run, error } = useAltina(record);
  const { actor } = usePersistenceStatus();
  const { busy, run: action } = usePilotActions(record, setMessage);
  const navigate = useNavigate();
  if (!run)
    return error ? (
      <p className="acc-notice" role="status">
        {error}
      </p>
    ) : null;
  const latest =
    run.expedienteVersion === record.version &&
    run.presentationId === record.submittedSnapshots?.at(-1)?.id;
  if (run.state === 'No ejecutada por configuración') return null;
  const pending = ['Pendiente', 'Procesando'].includes(run.state);
  const completed = run.state === 'Completada';
  const humanDecisionRecorded = ['Conforme documentalmente', 'Acreditado', 'Rechazado'].includes(
    record.status,
  );
  const progress = altinaProgress(
    run,
    activeAltinaEvaluators({ type: record.type, requirementsVersion: run.requirementsVersion }),
  );
  const title = (id: string) => {
    const r = record.requirementsSnapshot.find((r) => r.id === id);
    return r ? requirementTitle(r) : 'Requisito';
  };
  const label = (s: string | null) =>
    s === 'Prevalidación conforme'
      ? 'Conforme'
      : s === 'Prevalidación con observaciones'
        ? 'Subsanación requerida'
        : s;
  const failed = run.state === 'Fallida';
  const findings = run.state === 'Completada' && run.outcome !== 'Prevalidación conforme';
  const canAct =
    latest &&
    record.status === 'En prevalidación' &&
    actor?.subject === record.workflow?.submittedBy.subject;
  const human =
    altinaAllowsHumanReview(record, run) &&
    ['Presentado', 'Subsanación presentada'].includes(record.status);
  return (
    <section className="acc-review-data" aria-label="Altina">
      <span className="eyebrow">ALTINA</span>
      <h3>Agente de Prevalidación TEA</h3>
      {run.provider.simulated && <p className="acc-meta">Prevalidación de prueba</p>}
      <div role="status" aria-live="polite" aria-atomic="true">
        <strong>
          {failed
            ? 'ALTINA NO PUDO COMPLETAR LA PREVALIDACIÓN'
            : completed
              ? 'PREVALIDACIÓN DE ALTINA FINALIZADA'
              : run.state === 'Pendiente'
                ? 'Expediente recibido. Altina iniciará el análisis.'
                : 'Altina está analizando el expediente…'}
        </strong>
        {pending && <p>Revisando evidencias y requisitos técnicos.</p>}
        {completed && <p className="acc-altina-outcome">{label(run.outcome)}</p>}
        <p className="acc-meta">
          Versión analizada: {run.expedienteVersion} ·{' '}
          {latest
            ? 'Presentación actual'
            : 'Resultado histórico; no corresponde a los cambios actuales'}
        </p>
        {human && <p>Disponible para revisión humana.</p>}
        {failed && (
          <p>
            {run.error?.code === 'OPENAI_MANUAL_PREPARATION'
              ? 'Altina no pudo completar el análisis del manual por un problema de procesamiento. Puedes reintentar o continuar a revisión humana.'
              : run.error?.code === 'TIMEOUT'
                ? 'Altina no pudo completar el análisis dentro del tiempo disponible. Puedes reintentar o continuar a revisión humana.'
                : 'Altina no pudo completar el análisis por un problema de procesamiento o conexión. Puedes reintentar o continuar a revisión humana.'}
          </p>
        )}
        {error && (
          <p className="acc-notice">
            No se pudo actualizar el avance de Altina. Se conserva la última información recibida.
          </p>
        )}
      </div>
      {pending && (
        <div className={`acc-altina-activity${error ? ' is-disconnected' : ''}`} role="status">
          <span>
            {error
              ? 'No se pudo confirmar la conexión. Mostramos el último avance recibido.'
              : run.activeRequirement
                ? `Altina está analizando: ${title(run.activeRequirement)}`
                : 'Altina está preparando el análisis…'}
          </span>
          {!error && (
            <div className="acc-altina-activity-track" aria-hidden="true">
              <span />
            </div>
          )}
        </div>
      )}
      {pending && progress.total > 0 && (
        <div className="acc-altina-progress" aria-busy="true">
          <div className="acc-altina-progress-label">
            <span>
              {progress.completed} de {progress.total} requisitos analizados
            </span>
            <span aria-hidden="true">{progress.percentage} %</span>
          </div>
          <progress
            value={progress.completed}
            max={progress.total}
            aria-label="Avance de Altina"
            aria-valuetext={`${progress.completed} de ${progress.total} requisitos analizados`}
          />
          {progress.completed === progress.total && <p>Altina está finalizando el resultado.</p>}
          <ul className="acc-altina-progress-list">
            {progress.items.map((item) => (
              <li key={item.id}>
                <span aria-hidden="true">
                  {item.state === 'done' ? '✓' : item.state === 'active' ? '●' : '○'}
                </span>
                <span>{title(item.id)}</span>
                <span>
                  {item.state === 'done'
                    ? 'Analizado'
                    : item.state === 'active'
                      ? 'Analizando'
                      : 'Pendiente'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {completed && !!run.results.length && (
        <div className="acc-altina-results">
          {run.results.map((result) => (
            <article className="acc-altina-requirement" key={result.requirementId}>
              <h4>{title(result.requirementId)}</h4>
              {(result.parts?.length
                ? result.parts
                : [
                    {
                      slotId: result.requirementId,
                      label: '',
                      outcome: result.outcome,
                      findings: result.findings,
                      action: result.action,
                    },
                  ]
              ).map((part) => (
                <section key={part.slotId} className="acc-altina-part">
                  {part.label && <h5>{part.label}</h5>}
                  <p>
                    <strong>Resultado:</strong>{' '}
                    {part.slotId === 'human-decision'
                      ? humanDecisionRecorded
                        ? 'Decisión humana registrada'
                        : 'Pendiente de decisión humana'
                      : label(part.outcome)}
                  </p>
                  {part.slotId === 'human-decision' && humanDecisionRecorded ? (
                    <p>
                      La decisión del revisor está disponible en el proceso y el historial del
                      expediente.
                    </p>
                  ) : part.findings.length ? (
                    <p>
                      <strong>Hallazgo:</strong>{' '}
                      {part.findings
                        .filter(
                          (f) =>
                            !/(requiresAI|OpenAI|Mock|motor determin|interpretación documental)/i.test(
                              f,
                            ),
                        )
                        .join(' ')}
                    </p>
                  ) : (
                    <p>Sin hallazgos para este alcance.</p>
                  )}
                  {part.action && !(part.slotId === 'human-decision' && humanDecisionRecorded) && (
                    <p>
                      <strong>Acción requerida:</strong> {part.action}
                    </p>
                  )}
                </section>
              ))}
            </article>
          ))}
        </div>
      )}
      {canAct && (failed || findings) && (
        <div className="acc-actions">
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              void action({
                action: failed ? 'reintentar-altina' : 'corregir-altina',
                runId: run.id,
              }).then((ok) => {
                if (ok && !failed)
                  navigate(`${recordPath(record.type)}/${record.id}?editar=1&requisito=datos`);
              })
            }
          >
            {failed ? 'REINTENTAR ALTINA' : 'CORREGIR EXPEDIENTE'}
          </button>
          <button
            disabled={busy}
            onClick={() => void action({ action: 'continuar-revision-humana', runId: run.id })}
          >
            CONTINUAR A REVISIÓN HUMANA
          </button>
        </div>
      )}
      {runs.length > 1 && (
        <details>
          <summary>Ejecuciones anteriores ({runs.length - 1})</summary>
          {runs
            .filter((r) => r.id !== run.id)
            .map((r) => (
              <p className="acc-meta" key={r.id}>
                Versión {r.expedienteVersion} · {r.outcome ?? r.state} ·{' '}
                {new Date(r.requestedAt).toLocaleString('es-PE')}
              </p>
            ))}
        </details>
      )}
    </section>
  );
}

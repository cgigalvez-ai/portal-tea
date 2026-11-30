import type { ReviewObservation } from '../domain/models';
import type { CorrectionDecision } from '../domain/reviewDecisions';
export function SubsanationReview({
  observation: o,
  busy,
  canReview,
  decision,
  onDecision,
}: {
  observation: ReviewObservation;
  busy: boolean;
  canReview: boolean;
  decision?: CorrectionDecision;
  onDecision: (value: CorrectionDecision) => void;
}) {
  return (
    <section
      id={`subsanation-${o.id}`}
      tabIndex={-1}
      className="acc-correction-summary"
      aria-label="Validación de la subsanación"
    >
      <h4>Validación de la subsanación</h4>
      <p>
        <strong>Observación:</strong> {o.text}
      </p>
      {o.correctionRequests?.at(-1) && (
        <p>
          <strong>Última corrección solicitada:</strong> {o.correctionRequests.at(-1)!.text}
        </p>
      )}
      {o.reply ? (
        <>
          <p>
            <strong>Corrección presentada:</strong>{' '}
            {o.reply.text || 'Consulta los cambios en datos y evidencias.'}
          </p>
          <p className="acc-meta">
            {o.reply.actor.name} · versión {o.reply.version}
          </p>
          {!!o.reply.changes?.length && (
            <ul>
              {o.reply.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
          <div className="acc-actions">
            <button
              disabled={busy || !canReview}
              aria-pressed={decision?.kind === 'corrected'}
              onClick={() => onDecision({ kind: 'corrected' })}
            >
              Marcar como corregido
            </button>
            <button
              disabled={busy || !canReview}
              aria-pressed={decision?.kind === 'return'}
              onClick={() =>
                onDecision({ kind: 'return', text: o.correctionRequests?.at(-1)?.text ?? o.text })
              }
            >
              Solicitar corrección
            </button>
          </div>
          <p role="status">
            {decision?.kind === 'corrected'
              ? 'Marcada como corregida · pendiente de confirmar'
              : decision?.kind === 'return'
                ? 'Requiere otra corrección · pendiente de enviar'
                : 'Sin revisar'}
          </p>
          {decision?.kind === 'return' && (
            <label className="acc-field">
              Indica qué falta corregir
              <textarea
                rows={2}
                maxLength={4000}
                disabled={busy || !canReview}
                value={decision.text}
                onChange={(e) => onDecision({ kind: 'return', text: e.target.value })}
              />
            </label>
          )}
        </>
      ) : (
        <p>Pendiente de respuesta del registrante.</p>
      )}
      {o.replyHistory?.length || o.correctionRequests?.length ? (
        <details>
          <summary>Historial de esta observación</summary>
          {o.replyHistory?.map((r, i) => (
            <p key={`reply-${i}`}>
              Respuesta anterior · {r.actor.name} · versión {r.version}:{' '}
              {r.text || r.changes?.join(' ')}
            </p>
          ))}
          {o.correctionRequests?.map((r, i) => (
            <p key={`request-${i}`}>
              Solicitud · {r.actor.name} · versión {r.version}: {r.text}
            </p>
          ))}
        </details>
      ) : null}
    </section>
  );
}

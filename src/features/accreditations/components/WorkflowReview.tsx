import { requirementTitle } from '../domain/requirements';
import { PILOT_OPTIONAL_ATTACHMENTS } from '../domain/pilotPolicy';
import { SubmissionProgress } from './SubmissionFeedback';
import { displayTechnicalQuantity } from '../domain/technicalQuantities';
import { Link } from 'react-router';
import type { Accreditation } from '../domain/models';
import { fieldsFor } from '../domain/fields';
import { pilotSummary as summary } from '../domain/rules';
import { recordPath, visibleStatus, displayBrand } from '../domain/display';
export function WorkflowReview({
  record,
  duplicate,
  canPresent,
  presenting,
  onPresent,
}: {
  record: Accreditation;
  duplicate: boolean;
  canPresent: boolean;
  presenting: boolean;
  onPresent: () => void;
}) {
  const s = summary(record);
  const activeEvidence = record.evidence.filter((e) => !e.archived);
  const pendingObservations = record.observations.filter((o) => !o.resolved);
  const canFinalize = s.errors.length === 0 && !duplicate;
  return (
    <div className="acc-review-flow">
      <div className="acc-review-banner">
        <span className="eyebrow">REVISIÓN DEL SOLICITANTE</span>
        <h3>Todo el expediente, antes de enviarlo.</h3>
        <p>Revisar la completitud no constituye evaluación técnica ni aprobación.</p>
        <span className="acc-state-pill">{visibleStatus(record)}</span>
      </div>
      <div className="acc-review-metrics">
        {[
          [
            record.type === 'pemp-operator' ? 'Certificado adjunto' : 'Respondidos',
            `${s.answered} / ${s.total}`,
          ],
          ['Archivos activos', activeEvidence.length],
          ['No conformes', s.nonconforming],
          ['No aplica', s.notApplicable],
          [
            PILOT_OPTIONAL_ATTACHMENTS && record.type === 'pemp-equipment'
              ? 'Adjuntos sin cargar (opcionales)'
              : 'Evidencias pendientes',
            s.missingEvidence,
          ],
          ['Observaciones pendientes', pendingObservations.length],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <details className="acc-review-data">
        <summary>Resumen de datos</summary>
        <dl className="acc-definition">
          {fieldsFor(record.type).map((f) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>
                {(f.key === 'brand'
                  ? displayBrand(record.data)
                  : f.key === 'capacity' || f.key === 'height'
                    ? displayTechnicalQuantity(record.data, f.key)
                    : record.data[f.key]) || 'Sin definir'}
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <details className="acc-review-data">
        <summary>Respuestas y evidencias ({s.total} requisitos)</summary>
        {record.requirementsSnapshot.map((r) => (
          <div className="acc-review-line" key={r.id}>
            <strong>{requirementTitle(r)}</strong>
            <span>
              {record.type === 'pemp-operator'
                ? 'Certificado presentado para revisión'
                : record.responses[r.id]?.answer || 'Sin responder'}
            </span>
            <small>
              {activeEvidence
                .filter((e) => e.requisitoId === r.id)
                .map((e) => e.filename)
                .join(' · ') || 'Sin archivos activos'}
            </small>
          </div>
        ))}
      </details>
      {(s.errors.length > 0 || duplicate) && (
        <div className="acc-review-issues" role="alert">
          <h3>Información pendiente</h3>
          <ul>
            {s.errors.map((e, i) => (
              <li key={`${i}-${e}`}>{e}</li>
            ))}
            {duplicate && (
              <li>
                Existe otro expediente con la misma identidad o combinación de marca, modelo y
                serie.
              </li>
            )}
          </ul>
        </div>
      )}
      {s.nonconforming > 0 && (
        <p className="acc-error">
          Hay {s.nonconforming} requisitos No cumple. El expediente no puede acreditarse mientras
          existan no conformidades.
        </p>
      )}
      {s.notApplicable > 0 && (
        <p className="acc-institutional-note">
          Los No aplica requieren justificación y validación según las reglas de cada requisito.
        </p>
      )}
      {pendingObservations.map((o) => (
        <p className="acc-institutional-note" key={o.id}>
          {o.text}
        </p>
      ))}
      <section className="acc-finalize" aria-label="Envío del expediente">
        {presenting && <SubmissionProgress />}
        <div>
          <h3>Envía tu expediente para revisión</h3>
          <p>Se guardarán los datos y archivos y se conservará una copia de esta presentación.</p>
          <p className="acc-meta">
            {record.type === 'pemp-equipment'
              ? 'El envío aplica la configuración de Altina. La acreditación requiere revisión humana autorizada y las evidencias exigidas.'
              : 'La acreditación del operador requiere revisión humana y asociación con equipos acreditados vigentes.'}
          </p>
        </div>
        {record.status === 'Observado' ||
        (record.status === 'Borrador' && pendingObservations.length > 0) ? (
          <Link className="button primary" to={`${recordPath(record.type)}/${record.id}`}>
            Responder observaciones y reenviar
          </Link>
        ) : (
          <button
            className="button primary"
            disabled={!canFinalize || !canPresent}
            onClick={onPresent}
          >
            {presenting
              ? 'ENVIANDO EXPEDIENTE'
              : record.type === 'pemp-equipment'
                ? 'FINALIZAR REGISTRO Y ENVIAR A EVALUACIÓN'
                : 'Enviar a revisión documental'}
          </button>
        )}
      </section>
      {!pendingObservations.length && (
        <Link className="text-link" to={`${recordPath(record.type)}/${record.id}`}>
          Volver al expediente
        </Link>
      )}
    </div>
  );
}

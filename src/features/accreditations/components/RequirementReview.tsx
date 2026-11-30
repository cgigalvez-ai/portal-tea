import { useEffect, useRef, useState } from 'react';
import { SubsanationReview } from './SubsanationReview';
import type { CorrectionDecision } from '../domain/reviewDecisions';
import type { Accreditation } from '../domain/models';
import { requirementTitle } from '../domain/requirements';
import { currentAltinaRun } from '../domain/altina';
import { altinaAgent, storage } from '../services/session';
const positions = new Map<string, number>();
const notes = new Map<string, string>();
export function RequirementReview({
  record,
  busy,
  canObserve,
  onObserve,
  selectedRequirement,
  decisions = {},
  onDecision,
}: {
  record: Accreditation;
  busy: boolean;
  canObserve: boolean;
  selectedRequirement?: string;
  decisions?: Record<string, CorrectionDecision>;
  onDecision?: (id: string, decision: CorrectionDecision) => void;
  onObserve: (item: { text: string; requirementId: string }) => void;
}) {
  const key = `${record.id}/${record.workflow?.submittedVersion ?? record.version}`;
  const pending = record.observations.filter((o) => !o.resolved);
  const [all, setAll] = useState(!!selectedRequirement || !pending.length);
  const [index, setIndex] = useState(() =>
      selectedRequirement
        ? Math.max(
            0,
            record.requirementsSnapshot.findIndex((r) => r.id === selectedRequirement),
          )
        : (positions.get(key) ?? 0),
    ),
    [text, setText] = useState(() => notes.get(key) ?? ''),
    [message, setMessage] = useState('');
  const snapshot = record.submittedSnapshots?.at(-1);
  const focused = record.requirementsSnapshot.filter((r) =>
    pending.some((o) => o.requirementId === r.id),
  );
  const requirements = all || !focused.length ? record.requirementsSnapshot : focused;
  const activeIndex = Math.max(0, Math.min(index, requirements.length - 1));
  const requirement = requirements[activeIndex];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (selectedRequirement) heading.current?.focus();
  }, [selectedRequirement]);
  if (!snapshot || !requirement) return <p>No hay una presentación disponible para revisar.</p>;
  const response = snapshot.responses[requirement.id];
  const evidence = snapshot.evidence.filter((e) => !e.archived && e.requisitoId === requirement.id);
  const run = currentAltinaRun(record, altinaAgent.runs(record.id));
  const result =
    run?.state === 'Completada' && run.presentationId === snapshot.id
      ? run.results.find((r) => r.requirementId === requirement.id)
      : undefined;
  function move(next: number) {
    positions.set(key, next);
    setIndex(next);
    setText(notes.get(`${key}/${requirements[next]?.id}`) ?? '');
    setMessage('');
  }
  return (
    <section className="acc-review-data" aria-label="Revisión por requisito">
      <h3 ref={heading} tabIndex={-1}>
        {all ? 'Revisión por requisito' : 'Revisión de subsanaciones'}
      </h3>
      {pending.length > 0 && (
        <button
          disabled={busy}
          onClick={() => {
            setAll(!all);
            setIndex(0);
            setText('');
          }}
        >
          {all ? 'Ver subsanaciones' : 'Ver todos los requisitos'}
        </button>
      )}
      {!all && (
        <p className="acc-meta">
          Se muestran primero los requisitos observados de la presentación actual.
        </p>
      )}
      <p className="acc-meta">
        Presentación enviada · versión {snapshot.version}. Esta vista no modifica respuestas ni
        archivos.
      </p>
      <label className="acc-field">
        Ir al requisito
        <select value={activeIndex} disabled={busy} onChange={(e) => move(Number(e.target.value))}>
          {requirements.map((r, i) => (
            <option key={r.id} value={i}>
              {requirementTitle(r)}
            </option>
          ))}
        </select>
      </label>
      <div className="acc-actions">
        <button disabled={busy || activeIndex === 0} onClick={() => move(activeIndex - 1)}>
          Anterior
        </button>
        <span role="status">
          {activeIndex + 1} de {requirements.length}
        </span>
        <button
          disabled={busy || activeIndex >= requirements.length - 1}
          onClick={() => move(activeIndex + 1)}
        >
          {all ? 'Siguiente' : 'Siguiente subsanación'}
        </button>
      </div>
      <article>
        <h4>{requirementTitle(requirement)}</h4>
        <p>{requirement.text}</p>
        {record.type === 'pemp-equipment' && (
          <p>
            <strong>Respuesta:</strong> {response?.answer ?? 'Sin respuesta'}
          </p>
        )}
        {response?.justification && (
          <p>
            <strong>Justificación:</strong> {response.justification}
          </p>
        )}
        {response?.extra && (
          <p>
            <strong>Información complementaria:</strong> {response.extra}
          </p>
        )}
        {response?.systemConfiguration && (
          <p>
            <strong>Configuración:</strong>{' '}
            {response.systemConfiguration === 'restraint'
              ? 'Restricción'
              : 'Restricción y detención'}
          </p>
        )}
        {response?.alternativeDescription && (
          <p>
            <strong>Solución propuesta:</strong> {response.alternativeDescription}
          </p>
        )}
        {response?.declarationAccepted !== undefined && (
          <p>
            Declaración del solicitante: {response.declarationAccepted ? 'Aceptada' : 'Pendiente'}
          </p>
        )}
        {response?.exposedEdge !== undefined && (
          <p>Exposición a borde: {response.exposedEdge ? 'Sí' : 'No'}</p>
        )}
        <h5>Evidencias enviadas</h5>
        {!evidence.length ? (
          <p>No hay archivos incluidos para este requisito.</p>
        ) : (
          evidence.map((e) => {
            const url = storage.getDownloadUrl(e.archivoId);
            return (
              <div className="acc-file" key={e.archivoId}>
                <strong>{e.filename}</strong>
                <p>
                  Versión {e.version} · {(e.size / 1024).toFixed(1)} KB
                </p>
                {url && e.mimeType.startsWith('image/') && (
                  <img
                    src={url}
                    alt={`Evidencia de ${requirementTitle(requirement)}: ${e.filename}`}
                    loading="lazy"
                  />
                )}
                {url ? (
                  <a
                    className="text-link"
                    href={url}
                    download={e.filename}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir o descargar evidencia
                  </a>
                ) : (
                  <p>Archivo no disponible en esta sesión.</p>
                )}
              </div>
            );
          })
        )}
        <h5>Resultado de Altina</h5>
        {result ? (
          <>
            <p>{result.outcome}</p>
            {result.parts?.length
              ? result.parts.map((p) => (
                  <div key={p.slotId}>
                    <strong>
                      {p.label}: {p.outcome}
                    </strong>
                    {p.findings.map((f, i) => (
                      <p key={i}>{f}</p>
                    ))}
                  </div>
                ))
              : result.findings.map((f, i) => <p key={i}>{f}</p>)}
          </>
        ) : (
          <p>
            {run?.state === 'Fallida'
              ? 'Altina no completó la prevalidación. La revisión de este requisito es humana.'
              : 'No hay resultado de Altina disponible para este requisito en esta presentación.'}
          </p>
        )}
        {pending
          .filter((o) => o.requirementId === requirement.id)
          .map((o) => (
            <SubsanationReview
              key={o.id}
              observation={o}
              busy={busy}
              canReview={canObserve}
              decision={decisions[o.id]}
              onDecision={(value) => onDecision?.(o.id, value)}
            />
          ))}
        {!['Acreditado', 'Rechazado', 'Observado'].includes(record.status) &&
          !pending.some((o) => o.requirementId === requirement.id) && (
            <>
              <label className="acc-field">
                Observación sobre este requisito
                <textarea
                  rows={2}
                  maxLength={4000}
                  disabled={busy || !canObserve}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    notes.set(`${key}/${requirement.id}`, e.target.value);
                  }}
                />
              </label>
              <button
                disabled={busy || !canObserve || text.trim().length < 5}
                onClick={() => {
                  onObserve({ requirementId: requirement.id, text: text.trim() });
                  setText('');
                  notes.delete(`${key}/${requirement.id}`);
                  setMessage(
                    'Observación agregada a la lista. Pendiente de enviar junto con las demás.',
                  );
                }}
              >
                Agregar a observaciones
              </button>
              {!canObserve && <p>Inicia la revisión humana para preparar observaciones.</p>}
            </>
          )}
        {message && <p role="status">{message}</p>}
      </article>
    </section>
  );
}

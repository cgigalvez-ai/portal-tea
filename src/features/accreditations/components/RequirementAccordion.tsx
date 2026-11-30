import { ChevronDown, CircleCheck, Circle, CircleAlert, Paperclip } from 'lucide-react';
import type { Accreditation, Answer, Requirement } from '../domain/models';
import { evidenceSlots, pilotRequirementErrors as requirementErrors } from '../domain/rules';
import { PILOT_OPTIONAL_ATTACHMENTS } from '../domain/pilotPolicy';
import { updateResponse } from '../services/session';
import { RequirementBlock } from './RequirementBlock';
import { requirementTitle } from '../domain/requirements';
import { alternativeAnswer } from '../domain/annexB';
import { useLayoutEffect, useRef, useState } from 'react';
export function RequirementAccordion({
  record,
  requirement: r,
  open,
  onToggle,
  onOpen,
  showErrors,
}: {
  record: Accreditation;
  requirement: Requirement;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  showErrors: boolean;
}) {
  const response = record.responses[r.id];
  const row = useRef<HTMLDivElement>(null);
  const anchorTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (anchorTop.current === null || !row.current) return;
    const delta = row.current.getBoundingClientRect().top - anchorTop.current;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
    anchorTop.current = null;
  });
  function rememberPosition() {
    anchorTop.current = row.current?.getBoundingClientRect().top ?? null;
  }
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const answer = response?.answer;
  const missing = requirementErrors(record, r);
  const slots = evidenceSlots(r, response, record);
  const count = record.evidence.filter(
    (e) => !e.archived && e.requisitoId === r.id && slots.some((s) => s.id === e.slotId),
  ).length;
  const invalidUpload = slots.some((s) => uploadErrors[s.id]);
  const complete = !!answer && !invalidUpload && (answer === 'No cumple' || missing.length === 0);
  const state = invalidUpload
    ? 'Revisar'
    : !answer
      ? 'Pendiente'
      : complete
        ? 'Completo'
        : showErrors
          ? 'Revisar'
          : 'Falta completar';
  const Icon = complete
    ? CircleCheck
    : invalidUpload || (showErrors && answer)
      ? CircleAlert
      : Circle;
  return (
    <article className={`acc-requirement-card acc-inline-requirement ${open ? 'is-open' : ''}`}>
      <div ref={row} className="acc-requirement-row">
        <div className="acc-requirement-question">
          <h3 id={`title-${r.id}`}>{requirementTitle(r)}</h3>
          <p>{r.text}</p>
          {r.declaration && <small>Declaración del solicitante</small>}
        </div>
        <fieldset className="acc-answers" aria-labelledby={`title-${r.id}`}>
          <legend className="sr-only">Respuesta</legend>
          {(
            [
              'Cumple',
              'No cumple',
              ...(r.personalSystem ? [alternativeAnswer] : r.allowNA ? ['No aplica'] : []),
            ] as Answer[]
          ).map((choice) => (
            <label key={choice}>
              <input
                type="radio"
                name={r.id}
                checked={answer === choice}
                onChange={() => {
                  rememberPosition();
                  if (answer !== choice) {
                    setUploadErrors({});
                    updateResponse(record.id, r.id, {
                      justification: '',
                      extra: '',
                      answer: choice,
                    });
                  }
                  onOpen();
                }}
                onClick={() => {
                  if (answer === choice && !open) {
                    rememberPosition();
                    onOpen();
                  }
                }}
              />
              {choice}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="acc-requirement-details"
          aria-label={`Detalles de ${requirementTitle(r)}`}
          aria-expanded={!!answer && open}
          aria-controls={`panel-${r.id}`}
          disabled={!answer}
          onClick={() => {
            rememberPosition();
            onToggle();
          }}
        >
          <span className="acc-requirement-status" aria-live="polite">
            <Icon size={16} aria-hidden="true" />
            {state}
          </span>
          <ChevronDown size={16} className="acc-accordion-chevron" aria-hidden="true" />
        </button>
      </div>
      {answer && slots.length > 0 && (
        <p className="acc-collapsed-evidence">
          <Paperclip size={13} aria-hidden="true" />
          {count} de {slots.length} archivos
          {complete && count < slots.length && PILOT_OPTIONAL_ATTACHMENTS
            ? ' · adjuntos opcionales en pruebas'
            : ''}
        </p>
      )}
      <div
        id={`panel-${r.id}`}
        role="region"
        aria-labelledby={`title-${r.id}`}
        hidden={!answer || !open}
      >
        <RequirementBlock
          record={record}
          requirement={r}
          showErrors={showErrors}
          onUploadValidation={(slot, error) =>
            setUploadErrors((current) => ({ ...current, [slot]: error }))
          }
        />
      </div>
    </article>
  );
}

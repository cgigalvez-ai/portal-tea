import { OperatorRegistration } from './OperatorRegistration';
import { SubmissionProgress } from './SubmissionFeedback';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Accreditation } from '../domain/models';
import { correctionChanges } from '../domain/correctionChanges';
import { canEditDossier } from '../domain/reviewWorkflow';
import { fieldsFor } from '../domain/fields';
import { generalErrors, pilotSummary } from '../domain/rules';
import { requirementTitle } from '../domain/requirements';
import { saveDraft, updateData } from '../services/session';
import { RequirementAccordion } from './RequirementAccordion';
import { Fields } from './Fields';
import { RecordSaveStatus } from './RecordSaveStatus';
import { usePersistenceStatus } from './usePersistenceStatus';
import { usePilotActions } from './usePilotActions';
import { useBackendHealth } from './useBackendHealth';
const positions = new Map<string, number>();
const explanationDrafts = new Map<string, Record<string, string>>();
export function CorrectionWorkspace({
  record,
  setMessage,
}: {
  record: Accreditation;
  setMessage: (text: string) => void;
}) {
  const observations = record.observations.filter((o) => !o.resolved);
  const [query] = useSearchParams();
  const key = `${record.id}/${record.workflow?.submittedAt}`;
  const requested = observations.findIndex((o) => o.requirementId === query.get('requisito'));
  const [index, setIndex] = useState(() =>
      requested >= 0 ? requested : (positions.get(key) ?? 0),
    ),
    [open, setOpen] = useState(true),
    [saving, setSaving] = useState(false),
    [notice, setNotice] = useState(''),
    [showErrors, setShowErrors] = useState(false);
  const [explanations, changeExplanations] = useState<Record<string, string>>(
    () =>
      explanationDrafts.get(key) ??
      Object.fromEntries(
        observations
          .filter(
            (o) =>
              o.reply && !o.reply.automatic && o.reply.at > (record.workflow?.submittedAt ?? ''),
          )
          .map((o) => [o.id, o.reply!.text]),
      ),
  );
  function setExplanation(id: string, text: string) {
    const next = { ...explanations, [id]: text };
    explanationDrafts.set(key, next);
    changeExplanations(next);
  }
  const [generalRequirement, setGeneralRequirement] = useState(
    record.requirementsSnapshot[0]?.id ?? '',
  );
  const locked = useRef(false),
    heading = useRef<HTMLHeadingElement>(null);
  const { actor, phase } = usePersistenceStatus(),
    backend = useBackendHealth();
  const pilot = usePilotActions(record, setMessage);
  const observation = observations[Math.min(index, observations.length - 1)];
  const allowed =
    canEditDossier(record) &&
    phase === 'ready' &&
    actor?.subject === record.workflow?.submittedBy.subject;
  const busy = saving || pilot.busy;
  const requirement = record.requirementsSnapshot.find((r) => r.id === observation?.requirementId);
  const changes = correctionChanges(record, observation),
    allChanges = correctionChanges(record);
  async function save(advance: boolean) {
    if (locked.current || !allowed || busy) return;
    if (explanations[observation.id]?.trim() && explanations[observation.id].trim().length < 5) {
      setNotice('La explicación debe tener al menos 5 caracteres.');
      return;
    }
    locked.current = true;
    setSaving(true);
    setNotice('');
    try {
      await saveDraft(record.id);
      const explanation = explanations[observation.id]?.trim();
      if (
        explanation &&
        !(await pilot.run({
          action: 'responder',
          observationId: observation.id,
          text: explanation,
        }))
      )
        return;
      if (advance && index < observations.length - 1) {
        const next = index + 1;
        positions.set(key, next);
        setIndex(next);
        setOpen(true);
        heading.current?.focus();
        setNotice('Corrección guardada. Revisa la siguiente observación.');
      } else setNotice('Cambios guardados en Google. Pulsa Enviar correcciones cuando termines.');
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : 'No se pudo guardar. Tus cambios siguen en esta pantalla.',
      );
    } finally {
      setSaving(false);
      locked.current = false;
    }
  }
  if (!observation) return <p>No hay observaciones pendientes de corrección.</p>;
  return (
    <section className="acc-review-data" aria-label="Corregir observaciones">
      <h3 ref={heading} tabIndex={-1}>
        Corregir observaciones
      </h3>
      <RecordSaveStatus record={record} />
      {!allowed && (
        <p role="alert">Conecta Google con la cuenta que presentó el expediente para corregirlo.</p>
      )}
      <div className="acc-actions">
        <button
          disabled={busy || index === 0}
          onClick={() => {
            const next = index - 1;
            positions.set(key, next);
            setIndex(next);
            setOpen(true);
          }}
        >
          Anterior
        </button>
        <span role="status">
          Observación {index + 1} de {observations.length}
        </span>
      </div>
      <div className="acc-correction-summary">
        <strong>{requirement ? requirementTitle(requirement) : 'Observación general'}</strong>
        <p>{observation.correctionRequests?.at(-1)?.text ?? observation.text}</p>
      </div>
      <div inert={busy || !allowed} aria-busy={busy}>
        {record.type === 'pemp-operator' && (
          <OperatorRegistration record={record} showErrors={showErrors} />
        )}
        {record.type !== 'pemp-operator' && requirement && (
          <details>
            <summary>Corregir datos generales del equipo</summary>
            <Fields
              fields={fieldsFor(record.type)}
              data={record.data}
              errors={showErrors ? generalErrors(record) : {}}
              onChange={(data) => updateData(record.id, data)}
            />
          </details>
        )}
        {record.type === 'pemp-operator' ? null : requirement ? (
          <RequirementAccordion
            key={observation.id}
            record={record}
            requirement={requirement}
            open={open}
            onToggle={() => setOpen(!open)}
            onOpen={() => setOpen(true)}
            showErrors={showErrors}
          />
        ) : (
          <>
            <Fields
              fields={fieldsFor(record.type)}
              data={record.data}
              errors={showErrors ? generalErrors(record) : {}}
              onChange={(data) => updateData(record.id, data)}
            />
            <p>Para corregir archivos, selecciona el requisito correspondiente:</p>
            <label className="acc-field">
              Requisito a corregir
              <select
                value={generalRequirement}
                onChange={(e) => {
                  setGeneralRequirement(e.target.value);
                  setOpen(true);
                }}
              >
                {record.requirementsSnapshot.map((r) => (
                  <option key={r.id} value={r.id}>
                    {requirementTitle(r)}
                  </option>
                ))}
              </select>
            </label>
            {record.requirementsSnapshot
              .filter((r) => r.id === generalRequirement)
              .map((r) => (
                <RequirementAccordion
                  key={r.id}
                  record={record}
                  requirement={r}
                  open={open}
                  onToggle={() => setOpen(!open)}
                  onOpen={() => setOpen(true)}
                  showErrors={showErrors}
                />
              ))}
          </>
        )}
      </div>
      <label className="acc-field">
        Describe la corrección realizada
        <textarea
          rows={2}
          maxLength={4000}
          disabled={busy || !allowed}
          value={explanations[observation.id] ?? ''}
          onChange={(e) => setExplanation(observation.id, e.target.value)}
        />
        <span className="acc-meta">
          Opcional si modificaste datos o archivos; obligatoria si respondes únicamente con una
          aclaración.
        </span>
      </label>
      <div className="acc-correction-summary">
        <strong>Cambios realizados</strong>
        {changes.length ? (
          <ul>
            {changes.map((change, i) => (
              <li key={i}>{change}</li>
            ))}
          </ul>
        ) : (
          <p>
            No se detectaron cambios para esta observación. El revisor comprobará lo presentado.
          </p>
        )}
      </div>
      {notice && (
        <p role="status" className="acc-notice">
          {notice}
        </p>
      )}
      <div className="acc-actions">
        <button
          disabled={busy || !allowed}
          onClick={() => void save(index < observations.length - 1)}
        >
          {saving
            ? 'Guardando…'
            : index < observations.length - 1
              ? 'Guardar corrección y continuar'
              : 'Guardar corrección'}
        </button>
      </div>
      <section className="acc-finalize">
        {pilot.busy && <SubmissionProgress corrections />}
        <div>
          <h4>Enviar correcciones</h4>
          <p>
            Se guardarán los datos, los archivos nuevos y las explicaciones de las correcciones para
            su revisión.
          </p>
          <p>
            {allChanges.length} cambios detectados. {observations.length} observaciones pendientes
            de validar por el revisor.
          </p>
        </div>
        <button
          className="button primary"
          disabled={busy || !allowed || backend.available === false}
          onClick={() => {
            setShowErrors(true);
            if (pilotSummary(record).errors.length) {
              setNotice(pilotSummary(record).errors.join(' '));
              return;
            }
            const missing = observations.find(
              (o) =>
                !correctionChanges(record, o).length &&
                (explanations[o.id]?.trim().length ?? 0) < 5,
            );
            const invalid = observations.find((o) => {
              const text = explanations[o.id]?.trim();
              return text && text.length < 5;
            });
            if (missing || invalid) {
              setNotice(
                'Describe la corrección con al menos 5 caracteres cuando no haya cambios en datos o archivos.',
              );
              return;
            }
            void pilot
              .run([
                ...observations
                  .filter((o) => explanations[o.id]?.trim())
                  .map((o) => ({
                    action: 'responder' as const,
                    observationId: o.id,
                    text: explanations[o.id].trim(),
                  })),
                { action: 'presentar' },
              ])
              .then((ok) => {
                if (ok) explanationDrafts.delete(key);
              });
          }}
        >
          {pilot.busy ? 'Enviando correcciones…' : 'Enviar correcciones'}
        </button>
      </section>
      {backend.available === false && (
        <p className="acc-error" role="alert">
          Servidor sin conexión. Conserva esta pantalla y vuelve a comprobar.{' '}
          <button onClick={backend.check} disabled={backend.checking}>
            Comprobar conexión
          </button>
        </p>
      )}
      {pilot.feedback && (
        <p
          className={pilot.feedback.kind === 'error' ? 'acc-error' : 'acc-notice'}
          role={pilot.feedback.kind === 'error' ? 'alert' : 'status'}
        >
          {pilot.feedback.text}
        </p>
      )}
    </section>
  );
}

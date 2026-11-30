import { OperatorReviewSummary } from './OperatorReviewSummary';
import { operatorApprovalBlockers } from '../domain/operatorApproval';
import { useAccreditations } from './useAccreditations';
import { useState } from 'react';
import type { Accreditation } from '../domain/models';
import { requirementTitle } from '../domain/requirements';
import {
  reviewDecisionSummary,
  type CorrectionDecision,
  type PreparedObservation,
} from '../domain/reviewDecisions';
import { equipmentApprovalBlockers } from '../domain/equipmentApproval';
import { requirementErrors } from '../domain/rules';
import { PILOT_OPTIONAL_ATTACHMENTS } from '../domain/pilotPolicy';
import { getRecord, persistence } from '../services/session';
import { SubsanationReview } from './SubsanationReview';
import { RequirementReview } from './RequirementReview';
import { usePilotActions } from './usePilotActions';
import { usePersistenceStatus } from './usePersistenceStatus';
import { useBackendHealth } from './useBackendHealth';
import { AccreditationConfirmation } from './AccreditationConfirmation';
import { AccreditationProgress } from './AccreditationProgress';
import { downloadCertificate } from './downloadCertificate';
const drafts = new Map<
  string,
  { observations: PreparedObservation[]; decisions: Record<string, CorrectionDecision> }
>();
export function ReviewerWorkspace({
  record,
  busy,
  run,
  feedback,
  setMessage,
}: {
  record: Accreditation;
  busy: boolean;
  run: ReturnType<typeof usePilotActions>['run'];
  feedback: ReturnType<typeof usePilotActions>['feedback'];
  setMessage: (message: string) => void;
}) {
  const key = `${record.id}/${record.workflow?.submittedAt}`;
  const [draft, changeDraft] = useState(
    () => drafts.get(key) ?? { observations: [], decisions: {} },
  );
  function saveDraft(next: typeof draft) {
    drafts.set(key, next);
    changeDraft(next);
  }
  const [modal, setModal] = useState(false),
    [rejecting, setRejecting] = useState(false),
    [rejection, setRejection] = useState(''),
    [notice, setNotice] = useState(''),
    [trial, setTrial] = useState(false),
    [conformity, setConformity] = useState(''),
    [selectedRequirement, setSelectedRequirement] = useState<string>();
  const { actor } = usePersistenceStatus();
  const backend = useBackendHealth();
  const records = useAccreditations();
  const reviewing = record.status === 'En revisión humana';
  const equipment = record.type === 'pemp-equipment';
  const d = reviewDecisionSummary(record, draft.decisions, draft.observations);
  const blockers = equipment
    ? equipmentApprovalBlockers(d.preview)
    : operatorApprovalBlockers(d.preview, records);
  const disabled = busy || backend.available === false;
  const title = (id?: string) => {
    const r = record.requirementsSnapshot.find((r) => r.id === id);
    return r ? requirementTitle(r) : 'Observación general';
  };
  const decide = (id: string, decision: CorrectionDecision) =>
    saveDraft({ ...draft, decisions: { ...draft.decisions, [id]: decision } });
  const commands = () =>
    d.corrected
      .filter((o) => !getRecord(record.id)?.observations.find((r) => r.id === o.id)?.resolved)
      .map((o) => ({ action: 'resolver' as const, observationId: o.id, text: '' }));
  async function finish(accredit: boolean) {
    if (disabled || d.unreviewed.length || d.invalid.length) return;
    const ops: Parameters<typeof run>[0] = commands();
    if (accredit)
      ops.push(
        equipment ? { action: 'acreditar-equipo', text: '' } : { action: 'acreditar-operador' },
      );
    else
      ops.push({
        action: 'observar',
        text: 'Observaciones de revisión humana',
        observations: d.outgoing,
      });
    const ok = await run(ops);
    if (!ok) return;
    drafts.delete(key);
    changeDraft({ observations: [], decisions: {} });
    setModal(false);
    if (accredit && equipment) {
      const approved = getRecord(record.id);
      if (approved?.status === 'Acreditado' && approved.code) {
        try {
          await downloadCertificate(approved.id, approved.code);
        } catch {
          setMessage(
            'Equipo acreditado. No se pudo iniciar la descarga; utiliza Descargar documento de acreditación.',
          );
        }
      }
    }
  }
  return (
    <>
      {!reviewing &&
        ['Presentado', 'Subsanación presentada', 'Conforme documentalmente'].includes(
          record.status,
        ) && (
          <p className="acc-meta">
            Consulta en solo lectura. Inicia la revisión para registrar observaciones o tomar una
            decisión.
          </p>
        )}
      {!equipment && <OperatorReviewSummary record={record} />}
      <RequirementReview
        key={`${key}/${selectedRequirement ?? 'default'}`}
        record={record}
        busy={busy}
        canObserve={reviewing}
        selectedRequirement={selectedRequirement}
        decisions={draft.decisions}
        onDecision={decide}
        onObserve={(o) => {
          if (d.outgoing.length >= 30) {
            setNotice('Envía el lote actual antes de agregar más observaciones.');
            return;
          }
          saveDraft({ ...draft, observations: [...draft.observations, o] });
        }}
      />
      {record.observations
        .filter((o) => !o.resolved && !o.requirementId)
        .map((o) => (
          <SubsanationReview
            key={o.id}
            observation={o}
            busy={busy}
            canReview={reviewing}
            decision={draft.decisions[o.id]}
            onDecision={(value) => decide(o.id, value)}
          />
        ))}
      {reviewing && (
        <section className="acc-review-data" aria-label="Resultado de la revisión">
          <h3>Resultado de la revisión</h3>
          {d.pending.length > 0 && (
            <p role="status">
              {d.pending.length} subsanaciones: {d.corrected.length} corregidas ·{' '}
              {d.outgoing.length - draft.observations.length} requieren corrección ·{' '}
              {d.unreviewed.length} sin revisar.
            </p>
          )}
          {(draft.observations.length > 0 || Object.keys(draft.decisions).length > 0) && (
            <p className="acc-meta">
              Decisiones pendientes de confirmar. Se guardarán al enviar para corrección o confirmar
              la acreditación.
            </p>
          )}
          {d.outgoing.length > 0 && (
            <ol aria-label="Observaciones por enviar">
              {d.outgoing.map((o, i) => (
                <li key={o.observationId ?? `new-${i}`} className="acc-review-data">
                  <strong>{title(o.requirementId)}</strong>
                  {o.observationId ? (
                    <p>{o.text}</p>
                  ) : (
                    <label className="acc-field">
                      Corrección solicitada
                      <textarea
                        rows={2}
                        maxLength={4000}
                        disabled={busy}
                        value={o.text}
                        onChange={(e) => {
                          if (o.observationId)
                            decide(o.observationId, { kind: 'return', text: e.target.value });
                          else
                            saveDraft({
                              ...draft,
                              observations: draft.observations.map((x) =>
                                x === o ? { ...x, text: e.target.value } : x,
                              ),
                            });
                        }}
                      />
                    </label>
                  )}
                  {o.observationId && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const card = document.getElementById(`subsanation-${o.observationId}`);
                        if (card) card.focus();
                        else setSelectedRequirement(o.requirementId);
                      }}
                    >
                      Editar
                    </button>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (o.observationId) {
                        const next = { ...draft.decisions };
                        delete next[o.observationId];
                        saveDraft({ ...draft, decisions: next });
                      } else
                        saveDraft({
                          ...draft,
                          observations: draft.observations.filter((x) => x !== o),
                        });
                    }}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ol>
          )}
          {d.unreviewed.length > 0 && (
            <p className="acc-notice">
              Revisa las {d.unreviewed.length} subsanaciones pendientes antes de finalizar.
            </p>
          )}
          {d.outgoing.length > 0 ? (
            <button
              className="button primary"
              disabled={
                disabled ||
                d.unreviewed.length > 0 ||
                d.invalid.length > 0 ||
                d.outgoing.length > 30 ||
                d.outgoing.some((o) => o.text.trim().length < 5 || o.text.trim().length > 4000)
              }
              onClick={() => void finish(false)}
            >
              {busy ? 'Enviando correcciones…' : 'Enviar para corrección'}
            </button>
          ) : (
            d.unreviewed.length === 0 && (
              <>
                <div className="acc-actions">
                  {record.observations.length === 0 && (
                    <button disabled={disabled} onClick={() => setRejecting(true)}>
                      Rechazar expediente
                    </button>
                  )}
                  <button
                    className="button primary"
                    disabled={
                      disabled || blockers.length > 0 || (equipment && !actor?.canAccreditEquipment)
                    }
                    onClick={() => setModal(true)}
                  >
                    {equipment ? 'Acreditar equipo' : 'Acreditar operador'}
                  </button>
                </div>
                {blockers.length > 0 && (
                  <p className="acc-notice">
                    {equipment
                      ? 'No puedes acreditar todavía: '
                      : 'No puedes acreditar al operador todavía: '}
                    {blockers.join(' ')}
                  </p>
                )}
                {equipment && !actor?.canAccreditEquipment && (
                  <p>Tu cuenta no tiene permiso de emisión de certificados.</p>
                )}
                {record.requirementsSnapshot
                  .filter((r) => requirementErrors(record, r).length > 0)
                  .map((r) => (
                    <button key={r.id} disabled={busy} onClick={() => setSelectedRequirement(r.id)}>
                      Revisar: {requirementTitle(r)}
                    </button>
                  ))}
              </>
            )
          )}
          {backend.available === false && (
            <p role="alert" className="acc-error">
              Servidor sin conexión. Conservamos las decisiones preparadas.{' '}
              <button onClick={backend.check} disabled={backend.checking}>
                Comprobar conexión
              </button>
            </p>
          )}
          {feedback?.kind === 'error' && !modal && (
            <p className="acc-error" role="alert">
              {feedback.text}
            </p>
          )}
          {busy && !modal && (
            <p role="status">Guardando resultado de revisión… No cierres esta pantalla.</p>
          )}
          {rejecting && d.outgoing.length === 0 && (
            <fieldset disabled={busy}>
              <legend>Rechazar expediente definitivamente</legend>
              <p>El expediente quedará cerrado, sin edición ni subsanación.</p>
              <label className="acc-field">
                Motivo del rechazo
                <textarea
                  value={rejection}
                  rows={3}
                  maxLength={4000}
                  onChange={(e) => setRejection(e.target.value)}
                />
              </label>
              <div className="acc-actions">
                <button
                  disabled={disabled || rejection.trim().length < 5}
                  onClick={() => void run({ action: 'rechazar', text: rejection })}
                >
                  Confirmar rechazo definitivo
                </button>
                <button
                  onClick={() => {
                    setRejecting(false);
                    setRejection('');
                  }}
                >
                  Cancelar
                </button>
              </div>
            </fieldset>
          )}
          {PILOT_OPTIONAL_ATTACHMENTS && equipment && (
            <details className="acc-review-data">
              <summary>Opciones de revisión de prueba</summary>
              {!trial ? (
                <button
                  disabled={
                    disabled ||
                    d.outgoing.length > 0 ||
                    d.unreviewed.length > 0 ||
                    blockers.length > 0
                  }
                  onClick={() => setTrial(true)}
                >
                  Finalizar solo la revisión de prueba, sin acreditar
                </button>
              ) : (
                <label className="acc-field">
                  Fundamento de la conformidad
                  <textarea
                    value={conformity}
                    maxLength={4000}
                    onChange={(e) => setConformity(e.target.value)}
                  />
                  <button
                    disabled={
                      disabled ||
                      conformity.trim().length < 5 ||
                      d.outgoing.length > 0 ||
                      d.unreviewed.length > 0 ||
                      blockers.length > 0
                    }
                    onClick={() =>
                      void run([
                        ...commands(),
                        { action: 'conformidad-documental', text: conformity },
                      ])
                    }
                  >
                    Registrar conformidad documental del piloto
                  </button>
                </label>
              )}
            </details>
          )}
        </section>
      )}
      {modal && (
        <AccreditationConfirmation
          busy={busy}
          operator={!equipment}
          validityText={
            record.data.certificateExpiry
              ? `Vigente hasta ${record.data.certificateExpiry}. La presentación acreditada quedará bloqueada.`
              : 'Vigencia indefinida: certificado sin vencimiento. La habilitación depende de la vigencia de cada equipo asociado.'
          }
          blocked={
            disabled ||
            blockers.length > 0 ||
            !!persistence.certificateState(record.id) ||
            (equipment ? !actor?.canAccreditEquipment : !actor?.canReviewPilot) ||
            d.outgoing.length > 0 ||
            d.unreviewed.length > 0
          }
          onCancel={() => setModal(false)}
          onConfirm={() => void finish(true)}
        >
          {busy && !persistence.certificateState(record.id) && (
            <progress aria-label="Guardando resultado de revisión" />
          )}
          <AccreditationProgress id={record.id} />
          {feedback?.kind === 'error' && (
            <p className="acc-error" role="alert">
              {feedback.text}
            </p>
          )}
        </AccreditationConfirmation>
      )}
      {notice && (
        <p role="status" className="acc-notice">
          {notice}
        </p>
      )}
      {record.observations.some((o) => o.resolved) && (
        <details className="acc-review-data">
          <summary>Historial de observaciones resueltas</summary>
          {record.observations
            .filter((o) => o.resolved)
            .map((o) => (
              <article key={o.id}>
                <h4>{title(o.requirementId)}</h4>
                <p>{o.text}</p>
                <p>Corregida · {o.resolution?.actor.name}</p>
              </article>
            ))}
        </details>
      )}
    </>
  );
}

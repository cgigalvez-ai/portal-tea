import { OperatorRegistration } from './OperatorRegistration';
import { RecordSaveStatus } from './RecordSaveStatus';
import { PILOT_OPTIONAL_ATTACHMENTS } from '../domain/pilotPolicy';
import { useNavigate, useSearchParams } from 'react-router';
import { recordPath } from '../domain/display';
import { usePilotActions } from './usePilotActions';
import { usePersistenceStatus } from './usePersistenceStatus';
import { useEffect, useRef, useState } from 'react';
import { Check, ArrowLeft, ArrowRight, Save } from 'lucide-react';
import type { Accreditation } from '../domain/models';
import { fieldsFor } from '../domain/fields';
import {
  generalErrors,
  pilotRequirementErrors as requirementErrors,
  pilotSummary as summary,
} from '../domain/rules';
import { formCompletion, stepErrors, wizardSteps } from '../domain/wizard';
import {
  duplicate,
  updateData,
  saveDraft,
  discardTemporaryDraft,
  persistence,
} from '../services/session';
import { equipmentIdentityKey } from '../domain/identity';
import { EquipmentHistoryConfirmation } from './EquipmentHistoryConfirmation';
import { useWizardSession } from './useWizardSession';
import { Fields } from './Fields';
import { RequirementAccordion } from './RequirementAccordion';
import { WorkflowReview } from './WorkflowReview';
import { PendingSubmissionGuard } from './SubmissionFeedback';
export function RecordWizard({
  record,
  onPresented,
}: {
  record: Accreditation;
  onPresented?: () => void;
}) {
  const navigate = useNavigate();
  const [{ step, visited, expanded, equipmentAcknowledgement }, setWizard] = useWizardSession(
    record.id,
  );
  const [confirmation, setConfirmation] = useState<{
    key: string;
    next: number | 'present';
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const equipmentKey = equipmentIdentityKey(record);
  const previousKey = useRef(equipmentKey);
  useEffect(() => {
    if (previousKey.current !== equipmentKey) {
      previousKey.current = equipmentKey;
      setWizard({ equipmentAcknowledgement: undefined });
    }
  }, [equipmentKey, setWizard]);
  useEffect(() => {
    if (!cancelling) return;
    const discard = !persistence.hasSavedRecord(record.id);
    void Promise.resolve(navigate(recordPath(record.type))).then(() => {
      if (discard) discardTemporaryDraft(record.id);
    });
  }, [cancelling, navigate, record.id, record.type]);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const { actor } = usePersistenceStatus();
  const pilot = usePilotActions(record, setNotice);
  const heading = useRef<HTMLHeadingElement>(null);
  const steps = wizardSteps(record);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRequirement = searchParams.get('requisito');
  useEffect(() => {
    if (!requestedRequirement) return;
    const target =
      requestedRequirement === 'datos'
        ? 0
        : steps.findIndex((item) => item.requirements.some((r) => r.id === requestedRequirement));
    if (target >= 0)
      setWizard({
        step: target,
        visited: Math.max(visited, target),
        expanded: requestedRequirement === 'datos' ? null : requestedRequirement,
      });
    const next = new URLSearchParams(searchParams);
    next.delete('requisito');
    setSearchParams(next, { replace: true });
  }, [requestedRequirement, searchParams, setSearchParams, setWizard, steps, visited]);
  const last = steps.length - 1;
  const activeStep = Math.min(step, steps.length - 1);
  const current = steps[activeStep];
  useEffect(() => {
    if (step >= steps.length) setWizard({ step: steps.length - 1, visited: steps.length - 1 });
  }, [step, steps.length, setWizard]);
  const s = summary(record);
  const completion = formCompletion(record);
  const repeated = record.type === 'pemp-operator' && !!duplicate(record);
  function needsConfirmation(next: number | 'present') {
    if (equipmentKey && duplicate(record) && equipmentAcknowledgement !== equipmentKey) {
      setConfirmation({ key: equipmentKey, next });
      return true;
    }
    return false;
  }
  function present() {
    void pilot.run({ action: 'presentar' }).then((ok) => {
      if (ok) {
        onPresented?.();
        void navigate(`${recordPath(record.type)}/${record.id}`);
      }
    });
  }
  function move(next: number, confirmed = false) {
    if (saving || pilot.busy) return;
    if (next > step) {
      const blocked = steps
        .slice(0, next)
        .findIndex((item, index) => stepErrors(record, item, index).length > 0);
      if (blocked >= 0 || repeated) {
        setShowErrors(true);
        setNotice(
          repeated
            ? 'Ya existe un expediente temporal con la misma identidad o combinación de marca, modelo y serie.'
            : 'Completa los campos y evidencias indicados antes de continuar.',
        );
        if (blocked >= 0) {
          setWizard({ step: blocked });
          const first = steps[blocked].requirements.find(
            (r) => requirementErrors(record, r).length > 0,
          );
          setWizard({ expanded: first?.id ?? null });
        }
        setTimeout(() => heading.current?.focus(), 0);
        return;
      }
      if (!confirmed && needsConfirmation(next)) return;
    }
    setWizard({ step: next, visited: Math.max(visited, next), expanded: null });
    setShowErrors(false);
    setNotice('');
    setTimeout(() => heading.current?.focus(), 0);
  }
  const firstId = '';
  return (
    <div className="acc-wizard acc-guided-wizard">
      <RecordSaveStatus record={record} />
      <PendingSubmissionGuard
        pending={!cancelling && step === last && ['Borrador', 'Observado'].includes(record.status)}
      />
      <EquipmentHistoryConfirmation
        open={!!confirmation && confirmation.key === equipmentKey}
        onDismiss={() => setConfirmation(null)}
        onCancel={() => {
          setConfirmation(null);
          setCancelling(true);
        }}
        onContinue={() => {
          if (!confirmation) return;
          const { key, next } = confirmation;
          if (key !== equipmentKey) {
            setConfirmation(null);
            return;
          }
          setWizard({ equipmentAcknowledgement: key });
          setConfirmation(null);
          if (next === 'present') present();
          else move(next, true);
        }}
      />
      <nav aria-label="Pasos del expediente" className="acc-stepper">
        <ol>
          {steps.map((item, index) => {
            const complete = index < visited && !stepErrors(record, item, index).length;
            return (
              <li
                key={item.label}
                className={`${index === step ? 'is-current' : ''} ${complete ? 'is-complete' : ''}`}
              >
                <button
                  type="button"
                  aria-current={index === step ? 'step' : undefined}
                  disabled={index > visited}
                  onClick={() => move(index)}
                >
                  <span className="acc-step-number">
                    {complete && index !== step ? (
                      <Check size={17} aria-hidden="true" />
                    ) : (
                      String(index + 1).padStart(2, '0')
                    )}
                  </span>
                  <span>
                    {item.label}
                    <small>
                      {index === step
                        ? 'Paso actual'
                        : complete
                          ? 'Completado'
                          : index > visited
                            ? 'Pendiente'
                            : 'Disponible'}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="acc-completion">
        <div>
          <strong>Completitud del expediente</strong>
          <span>
            {s.answered} de {s.total}{' '}
            {record.type === 'pemp-operator' ? 'certificado adjunto' : 'requisitos respondidos'}
          </span>
        </div>
        <progress
          max={completion.total}
          value={completion.complete}
          aria-label="Completitud del expediente"
        />
        <p>
          {PILOT_OPTIONAL_ATTACHMENTS && record.type === 'pemp-equipment'
            ? 'Datos y respuestas requeridos. Adjuntos opcionales durante las pruebas.'
            : record.type === 'pemp-operator'
              ? 'Datos y certificado requeridos.'
              : 'Datos, respuestas y evidencias requeridas.'}{' '}
          No representa aprobación.
        </p>
      </div>
      <div className="acc-stage-heading">
        <span>{String(step + 1).padStart(2, '0')}</span>
        <div>
          <p>
            PASO {step + 1} DE {steps.length}
          </p>
          <h2 ref={heading} tabIndex={-1}>
            {current.title}
          </h2>
          <p>{current.description}</p>
        </div>
      </div>
      {notice && (
        <p className="acc-notice" role="alert">
          {notice}
        </p>
      )}
      {step === 0 && record.type === 'pemp-operator' && (
        <div inert={pilot.busy || saving}>
          <OperatorRegistration record={record} showErrors={showErrors} />
        </div>
      )}
      {step === 0 && record.type === 'pemp-equipment' && (
        <div className="acc-data-surface">
          <span className="eyebrow">IDENTIFICACIÓN / DATOS GENERALES</span>
          <p className="acc-meta">Los campos marcados con * son obligatorios.</p>
          <Fields
            fields={fieldsFor(record.type)}
            data={record.data}
            errors={showErrors ? generalErrors(record) : {}}
            onChange={(data) => updateData(record.id, data)}
          />
        </div>
      )}
      {step > 0 && step < last && (
        <>
          <div className="acc-requirements-toolbar">
            <p>
              {current.requirements.filter((r) => record.responses[r.id]?.answer).length} /{' '}
              {current.requirements.length} respondidos en esta etapa
            </p>
            <span>Selecciona una respuesta para completar sus datos y adjuntos.</span>
          </div>
          {current.requirements.map((r) => (
            <RequirementAccordion
              key={r.id}
              record={record}
              requirement={r}
              open={(expanded ?? firstId) === r.id}
              onToggle={() => setWizard({ expanded: (expanded ?? firstId) === r.id ? '' : r.id })}
              onOpen={() => setWizard({ expanded: r.id })}
              showErrors={showErrors}
            />
          ))}
        </>
      )}
      {step === last && (
        <WorkflowReview
          record={record}
          duplicate={repeated}
          canPresent={!!actor && !pilot.busy && record.status !== 'Observado'}
          presenting={pilot.busy}
          onPresent={() => {
            if (!needsConfirmation('present')) present();
          }}
        />
      )}
      <div className="acc-wizard-actions">
        <div>
          {step > 0 && (
            <button type="button" onClick={() => move(step - 1)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Volver
            </button>
          )}
          <button
            type="button"
            disabled={saving || pilot.busy}
            onClick={() => {
              setSaving(true);
              void saveDraft(record.id)
                .then(setNotice)
                .catch((error: unknown) => {
                  setNotice(
                    error instanceof Error
                      ? error.message
                      : 'No se pudo guardar. Tus cambios se conservan en pantalla.',
                  );
                })
                .finally(() => setSaving(false));
            }}
          >
            <Save size={16} aria-hidden="true" />
            {saving ? 'Guardando…' : 'Guardar borrador'}
          </button>
        </div>
        {step < last && (
          <button className="button primary" type="button" onClick={() => move(step + 1)}>
            {step === last - 1 ? 'Revisar expediente' : 'Continuar'}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="acc-meta">
        Guardar borrador conserva los cambios en Google cuando la conexión está activa. No implica
        envío ni aprobación.
      </p>
    </div>
  );
}

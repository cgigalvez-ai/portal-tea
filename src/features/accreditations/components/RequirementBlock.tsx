import { PILOT_OPTIONAL_ATTACHMENTS } from '../domain/pilotPolicy';
import type { Accreditation, Requirement } from '../domain/models';
import { evidenceSlots, pilotRequirementErrors as requirementErrors } from '../domain/rules';
import { updateResponse } from '../services/session';
import { EvidenceUpload } from './EvidenceUpload';
import { PersonalSystemFields } from './PersonalSystemFields';
import { requirementTitle } from '../domain/requirements';
export function RequirementBlock({
  record,
  requirement: r,
  showErrors,
  onUploadValidation,
}: {
  record: Accreditation;
  requirement: Requirement;
  showErrors: boolean;
  onUploadValidation?: (slotId: string, error: string) => void;
}) {
  const response = record.responses[r.id] ?? { justification: '', extra: '' };
  const change = (patch: Partial<typeof response>) =>
    updateResponse(record.id, r.id, { ...response, ...patch });
  const errors = showErrors ? requirementErrors(record, r) : [];
  return (
    <fieldset className="acc-requirement">
      <legend>{requirementTitle(r)}</legend>
      {r.proposed && <p className="acc-institutional-note">{r.proposed}</p>}
      {response.answer === 'No cumple' && (
        <p className="acc-error">
          No conformidad registrada. Este requisito impide la acreditación.
        </p>
      )}
      {response.answer === 'No aplica' && (
        <>
          <label className="acc-field">
            Justificación obligatoria
            <textarea
              required
              value={response.justification}
              onChange={(e) => change({ justification: e.target.value })}
            />
          </label>
          {r.extra === 'new-equipment' && (
            <>
              <label className="acc-field">
                Fecha de fabricación del equipo nuevo
                <input
                  type="date"
                  value={response.extra}
                  required
                  onChange={(e) => change({ extra: e.target.value })}
                />
              </label>
              <p className="acc-institutional-note">
                Excepción únicamente para PEMP nueva menor de un año. Pendiente de validación
                institucional antes de considerarse definitiva.
              </p>
            </>
          )}
        </>
      )}
      {response.answer === 'Cumple' && r.extra === 'anchor' && (
        <label className="acc-field">
          Ubicación del conector de anclaje
          <select
            required
            value={response.extra}
            onChange={(e) => change({ extra: e.target.value })}
          >
            <option value="">Seleccionar</option>
            <option>Por debajo del anillo dorsal del arnés</option>
            <option>Por encima del anillo dorsal del arnés</option>
          </select>
        </label>
      )}
      {r.personalSystem && (
        <PersonalSystemFields record={record} response={response} change={change} />
      )}
      {r.id === 'PEMP-EQ-IV-15' && !r.personalSystem && (
        <p className="acc-notice">
          Grupo: {record.data.group || 'Pendiente'} · Tipo: {record.data.pempType || 'Pendiente'} ·
          Anclaje: {record.responses['PEMP-EQ-II-06A']?.extra || 'Pendiente'}. Estos datos no
          aprueban automáticamente compatibilidad, claridad requerida ni distancia libre de caída.
        </p>
      )}
      {evidenceSlots(r, response, record).length > 0 && (
        <h4 className="acc-evidence-heading">
          {PILOT_OPTIONAL_ATTACHMENTS
            ? 'Adjuntos opcionales durante las pruebas'
            : 'Evidencia requerida'}
        </h4>
      )}
      {evidenceSlots(r, response, record).map((slot) => (
        <EvidenceUpload
          key={slot.id}
          recordId={record.id}
          requirementId={r.id}
          slot={slot}
          onValidation={(error) => onUploadValidation?.(slot.id, error)}
          evidence={record.evidence.find(
            (e) => !e.archived && e.requisitoId === r.id && e.slotId === slot.id,
          )}
        />
      ))}
      {r.declaration && response.answer && (
        <p className="acc-meta">
          Declaración registrada por {response.declaredBy} ·{' '}
          {response.declaredAt ? new Date(response.declaredAt).toLocaleString('es-PE') : ''}
        </p>
      )}
      {errors.length > 0 && (
        <ul className="acc-error" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

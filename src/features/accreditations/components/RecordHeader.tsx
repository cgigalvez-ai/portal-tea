import { PILOT_OPTIONAL_ATTACHMENTS, PILOT_ATTACHMENT_NOTICE } from '../domain/pilotPolicy';
import type { Accreditation } from '../domain/models';
import { canEditDossier } from '../domain/reviewWorkflow';
import { summary } from '../domain/rules';
import { visibleStatus, displayBrand } from '../domain/display';
export function RecordHeader({ record, editing }: { record: Accreditation; editing: boolean }) {
  const equipment = record.type === 'pemp-equipment';
  const s = summary(record);
  return (
    <>
      <header className="acc-dossier-header">
        <div>
          <span className="eyebrow">
            PEMP / ACREDITACIÓN DE {equipment ? 'EQUIPO' : 'OPERADOR'}
          </span>
          <h1>
            {editing
              ? record.status === 'Observado'
                ? 'Subsanar expediente'
                : 'Nueva acreditación'
              : 'Expediente de acreditación'}
          </h1>
          <div className="acc-dossier-subject">
            <strong>
              {equipment
                ? record.data.equipmentType || 'Tipo de PEMP pendiente'
                : record.data.name || 'Operador por identificar'}
            </strong>
            <span>{record.data.company || 'Empresa pendiente'}</span>
            {equipment && (
              <span>
                Serie: {record.data.serial || 'Pendiente'}
                {record.data.brand ? ` · ${displayBrand(record.data)}` : ''}
                {record.data.model ? ` / ${record.data.model}` : ''}
              </span>
            )}
          </div>
        </div>
        <div className="acc-dossier-state">
          <span>ESTADO DEL EXPEDIENTE</span>
          <strong className="acc-state-pill">{visibleStatus(record)}</strong>
          <p>
            <b>
              {s.answered} / {s.total}
            </b>{' '}
            {equipment ? 'requisitos respondidos' : 'certificado adjunto'}
          </p>
        </div>
      </header>
      {PILOT_OPTIONAL_ATTACHMENTS && equipment && record.status !== 'Acreditado' && (
        <p className="acc-notice">{PILOT_ATTACHMENT_NOTICE}</p>
      )}
      <details className="acc-session-context">
        <summary>
          {record.status}
          {record.status !== 'Acreditado'
            ? ' · Sin validez como acreditación'
            : record.code
              ? ` · ${record.code}`
              : ''}
        </summary>
        <p>
          {canEditDossier(record)
            ? 'Los cambios pendientes se perderán al recargar. Usa Guardar borrador para conservarlos en Google.'
            : 'Presentación documental bloqueada para edición. Consulta la revisión y las observaciones.'}{' '}
          Referencia: {record.id} · {record.code || 'Código definitivo pendiente'} ·{' '}
          {record.requirementsVersion} · v{record.version}
        </p>
      </details>
    </>
  );
}

import { OperatorEquipment } from './OperatorEquipment';
import { RecordSaveStatus } from './RecordSaveStatus';
import { requirementTitle } from '../domain/requirements';
import { AltinaPanel } from './AltinaPanel';
import { displayTechnicalQuantity } from '../domain/technicalQuantities';
import { CertificatePanel } from './CertificatePanel';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Accreditation } from '../domain/models';
import { fieldsFor } from '../domain/fields';
import { summary } from '../domain/rules';
import {
  listRelations,
  relate,
  storage,
  generateDraftDocument,
  saveDraft,
} from '../services/session';
import { canEditDossier } from '../domain/reviewWorkflow';
import { PilotReviewPanel } from './PilotReviewPanel';
import { safetyNote } from '../services/documents';
import { useAccreditations } from './useAccreditations';
import { equipmentHistory } from '../domain/identity';
import { downloadBlob } from './download';
import { recordName, recordPath, visibleStatus, displayBrand } from '../domain/display';
const sections = ['Proceso', 'Consulta', 'Documentos', 'Historial'];
export function RecordDetail({
  record: a,
  message,
  setMessage,
}: {
  record: Accreditation;
  message: string;
  setMessage: (s: string) => void;
}) {
  const [section, setSection] = useState('Proceso');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const records = useAccreditations();
  const antecedents = equipmentHistory(a, records);
  const s = summary(a);
  const editable = canEditDossier(a);
  const candidates = records.filter((r) => r.type !== a.type);
  const relations = listRelations(a.id);
  async function pdf() {
    setBusy(true);
    try {
      const result = await generateDraftDocument(a.id);
      downloadBlob(result.blob, result.filename);
      setMessage('Borrador PDF descargado. No válido como acreditación.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Error al generar PDF.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {(!canEditDossier(a) || !a.observations.some((o) => !o.resolved)) && (
        <RecordSaveStatus record={a} />
      )}
      <div className="acc-actions">
        <Link className="text-link" to={recordPath(a.type)}>
          Volver al listado
        </Link>
      </div>
      <nav className="acc-tabs" aria-label="Secciones del expediente">
        {sections.map((item) => (
          <button
            key={item}
            aria-current={section === item ? 'page' : undefined}
            onClick={() => setSection(item)}
          >
            {item}
          </button>
        ))}
      </nav>
      {message &&
        ![
          'Registro enviado correctamente a revisión documental.',
          'Registro enviado correctamente a evaluación.',
          'Acción documental guardada en Google.',
        ].includes(message) && (
          <p className="acc-notice" role="status">
            {message}
          </p>
        )}
      <section className="acc-detail-section" aria-label={section}>
        <h2>{section}</h2>
        {section === 'Proceso' && (
          <>
            <CertificatePanel record={a} />
            <OperatorEquipment record={a} />
            <AltinaPanel record={a} setMessage={setMessage} />
            <PilotReviewPanel key={a.id} record={a} setMessage={setMessage} />
          </>
        )}
        {section === 'Consulta' && (
          <details className="acc-review-data">
            <summary>Datos del expediente</summary>
            <>
              <div className="acc-summary-grid">
                {[
                  ['Estado', visibleStatus(a)],
                  ['Tipo', a.type === 'pemp-equipment' ? 'Equipo PEMP' : 'Operador PEMP'],
                  ['Requisitos', s.total],
                  ['Cumple', s.conforming],
                  ['No cumple', s.nonconforming],
                  ['No aplica', s.notApplicable],
                  ['Evidencias pendientes', s.missingEvidence],
                  ['Observaciones abiertas', a.observations.filter((o) => !o.resolved).length],
                ].map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              <dl className="acc-definition">
                {fieldsFor(a.type).map((f) => (
                  <div key={f.key}>
                    <dt>{f.label}</dt>
                    <dd>
                      {(f.key === 'brand'
                        ? displayBrand(a.data)
                        : f.key === 'capacity' || f.key === 'height'
                          ? displayTechnicalQuantity(a.data, f.key)
                          : a.data[f.key]) || 'Sin definir'}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>Última actualización</dt>
                  <dd>{new Date(a.updatedAt).toLocaleString('es-PE')}</dd>
                </div>
              </dl>
            </>
          </details>
        )}
        {section === 'Consulta' && (
          <details className="acc-review-data">
            <summary>Respuestas a los requisitos</summary>
            {a.requirementsSnapshot.map((r) => (
              <article className="acc-review-requirement" key={r.id}>
                <h3>{requirementTitle(r)}</h3>
                <p>{r.text}</p>
                <strong>{a.responses[r.id]?.answer ?? 'Sin responder'}</strong>
                {a.responses[r.id]?.justification && (
                  <p>Justificación: {a.responses[r.id].justification}</p>
                )}
                {a.responses[r.id]?.extra && <p>Dato adicional: {a.responses[r.id].extra}</p>}
                {a.responses[r.id]?.systemConfiguration && (
                  <p>
                    Configuración:{' '}
                    {a.responses[r.id].systemConfiguration === 'restraint'
                      ? 'Restricción'
                      : 'Restricción + detención'}
                  </p>
                )}
                {a.responses[r.id]?.alternativeDescription && (
                  <p>Solución propuesta: {a.responses[r.id].alternativeDescription}</p>
                )}
                {a.responses[r.id]?.declarationAccepted && (
                  <p>Declaración de selección del sistema aceptada por el registrante.</p>
                )}
                {a.responses[r.id]?.exposedEdge && (
                  <p>Configuración seleccionada considerando borde expuesto.</p>
                )}
                {r.proposed && <p className="acc-notice">{r.proposed}</p>}
                {a.responses[r.id]?.declaredAt && (
                  <small>
                    Declarado por {a.responses[r.id].declaredBy} ·{' '}
                    {new Date(a.responses[r.id].declaredAt!).toLocaleString('es-PE')}
                  </small>
                )}
              </article>
            ))}
          </details>
        )}
        {section === 'Consulta' && antecedents.length > 0 && (
          <details className="acc-review-data">
            <summary>Antecedentes del equipo ({antecedents.length})</summary>
            <ul>
              {antecedents.map((r) => (
                <li key={r.id}>
                  <Link to={`${recordPath(r.type)}/${r.id}`}>
                    {[
                      r.data.company,
                      r.data.site,
                      r.code ?? visibleStatus(r),
                      new Date(r.createdAt).toLocaleDateString('es-PE'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
        {section === 'Documentos' && (
          <>
            <CertificatePanel record={a} />
            <OperatorEquipment record={a} />
            <AltinaPanel record={a} setMessage={setMessage} />
            {!a.evidence.length && <p>No hay archivos adjuntos.</p>}
            {a.evidence.map((e) => (
              <article className="acc-file" key={e.archivoId}>
                <strong>
                  {e.filename} {e.archived ? '(archivado / reemplazado)' : ''}
                </strong>
                <p>
                  {requirementTitle(
                    a.requirementsSnapshot.find((r) => r.id === e.requisitoId) ?? {
                      id: e.requisitoId,
                      title: 'Requisito',
                    },
                  )}{' '}
                  ·{' '}
                  {a.requirementsSnapshot
                    .find((r) => r.id === e.requisitoId)
                    ?.evidence.find((s) => s.id === e.slotId)?.label ?? 'Evidencia'}{' '}
                  · {e.mimeType} · {(e.size / 1024).toFixed(1)} KB · v{e.version}
                </p>
                <small>
                  {e.uploadedBy} · {new Date(e.uploadedAt).toLocaleString('es-PE')} ·{' '}
                  {e.storageProvider}
                </small>
                {storage.getDownloadUrl(e.archivoId) ? (
                  <a
                    className="text-link"
                    href={storage.getDownloadUrl(e.archivoId)}
                    download={e.filename}
                  >
                    Descargar archivo
                  </a>
                ) : (
                  <p>Binario no disponible; metadatos de trazabilidad conservados.</p>
                )}
              </article>
            ))}
          </>
        )}
        {section === 'Documentos' && (
          <>
            <p>
              Las plantillas son A4. El borrador contiene una advertencia visible en todas las
              páginas.
            </p>
            <div className="acc-actions">
              <button className="button secondary" disabled={busy} onClick={() => void pdf()}>
                {busy ? 'Generando…' : 'Descargar borrador PDF'}
              </button>
            </div>
            <p className="acc-meta">
              Documento oficial pendiente de acreditación, autorización, almacenamiento y
              verificación de autenticidad. No se emite QR válido.
            </p>
            {a.documents.map((d) => (
              <p key={d.id}>
                Borrador v{d.version} · {new Date(d.issuedAt).toLocaleString('es-PE')}
              </p>
            ))}
          </>
        )}
        {section === 'Historial' && a.workflow && (
          <details className="acc-review-data" open>
            <summary>Presentaciones y decisiones de revisión</summary>
            <ol className="acc-history">
              {a.workflow.events.map((event) => (
                <li key={event.id}>
                  <strong>
                    {
                      {
                        'corregir-altina': 'Corrección solicitada por el registrante',
                        'continuar-revision-humana': 'Continuar a revisión humana',
                        'reintentar-altina': 'Reintento de Altina',
                        presentar: 'Expediente enviado',
                        'iniciar-revision': 'Revisión iniciada',
                        observar: 'Corrección solicitada',
                        responder: 'Subsanación respondida',
                        resolver: 'Observación resuelta',
                        'conformidad-documental': 'Conformidad documental registrada',
                        rechazar: 'Expediente rechazado',
                        'acreditar-operador': 'Operador acreditado',
                        'acreditar-equipo': 'Equipo acreditado',
                      }[event.command.action]
                    }
                  </strong>
                  <span>
                    {event.actor.name} · {new Date(event.at).toLocaleString('es-PE')} · versión{' '}
                    {event.contentVersion}
                    {event.selfReview ? ' · Autorrevisión del piloto' : ''}
                  </span>
                  {'text' in event.command && <p>{event.command.text}</p>}
                </li>
              ))}
            </ol>
          </details>
        )}
        {section === 'Historial' && (
          <ol className="acc-history">
            {a.history.map((h) => (
              <li key={h.id}>
                <strong>{h.action}</strong>
                {h.detail && (
                  <details>
                    <summary>Detalle del cambio</summary>
                    <pre className="acc-audit-payload">{h.detail}</pre>
                  </details>
                )}
                <span>
                  {h.actor} · {new Date(h.at).toLocaleString('es-PE')} · v{h.version}
                </span>
              </li>
            ))}
          </ol>
        )}
        {section === 'Consulta' && (
          <details className="acc-review-data">
            <summary>Relaciones entre equipos y operadores</summary>
            <p>
              Relaciones entre equipos y operadores. Guarda ambos expedientes y sus cambios para
              conservarlas en Google. No modifican estados individuales ni acreditan compatibilidad.
            </p>
            <label className="acc-field">
              {a.type === 'pemp-equipment' ? 'Operador' : 'Equipo'}
              <select
                disabled={!editable}
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Seleccionar expediente de esta sesión</option>
                {candidates.map((r) => (
                  <option key={r.id} value={r.id}>
                    {recordName(r)}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={!selected || !editable}
              onClick={() => {
                relate(
                  a.type === 'pemp-equipment' ? a.id : selected,
                  a.type === 'pemp-operator' ? a.id : selected,
                );
                setSelected('');
                setMessage('Relación añadida. Guarda el borrador para conservarla en Google.');
              }}
            >
              Relacionar expedientes
            </button>
            {editable && (
              <button
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void saveDraft(a.id)
                    .then(setMessage)
                    .catch((e: unknown) =>
                      setMessage(e instanceof Error ? e.message : 'No se pudo guardar.'),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                Guardar relaciones
              </button>
            )}
            {relations.length ? (
              relations.map((r) => (
                <p key={r.id}>
                  Equipo {recordName(records.find((a) => a.id === r.equipmentId)!)} ↔ Operador{' '}
                  {recordName(records.find((a) => a.id === r.operatorId)!)}
                </p>
              ))
            ) : (
              <p>No hay relaciones registradas.</p>
            )}
          </details>
        )}
      </section>
      <p className="acc-safety">{safetyNote}</p>
    </>
  );
}

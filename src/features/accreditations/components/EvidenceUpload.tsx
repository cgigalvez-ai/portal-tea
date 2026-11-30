import { useId, useState } from 'react';
import type { Evidence, EvidenceSlot } from '../domain/models';
import { evidenceFileLimit, fileError } from '../domain/rules';
import { attachEvidence, removeEvidence, storage } from '../services/session';
export function EvidenceUpload({
  recordId,
  requirementId,
  slot,
  evidence,
  onValidation,
}: {
  recordId: string;
  requirementId: string;
  slot: EvidenceSlot;
  evidence?: Evidence;
  onValidation?: (error: string) => void;
}) {
  const id = useId();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function receive(file?: File) {
    if (!file) return;
    const invalid = fileError(file, slot.format, { requirementId, slotId: slot.id });
    if (invalid) {
      setError(invalid);
      onValidation?.(invalid);
      return;
    }
    setBusy(true);
    try {
      await attachEvidence(recordId, requirementId, slot.id, file);
      setError('');
      onValidation?.('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo adjuntar el archivo.');
      onValidation?.('No se pudo adjuntar el archivo.');
    } finally {
      setBusy(false);
    }
  }
  const url = evidence ? storage.getDownloadUrl(evidence.archivoId) : undefined;
  return (
    <div
      className="acc-upload"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void receive(e.dataTransfer.files[0]);
      }}
    >
      <label htmlFor={id}>
        {slot.label} <span aria-hidden="true">*</span>
      </label>
      <p>
        Selecciona o arrastra un archivo.{' '}
        {slot.format === 'pdf'
          ? 'PDF'
          : slot.format === 'image'
            ? 'JPG, JPEG o PNG'
            : 'PDF, JPG, JPEG o PNG'}{' '}
        · Máximo {evidenceFileLimit(requirementId, slot.id) / 1024 / 1024} MB.
      </p>
      {requirementId === 'PEMP-EQ-II-02' && slot.id === 'manual-photo' && (
        <p className="acc-meta">
          Procure que la fotografía permita ver la portada o primera página del manual y su
          ubicación física dentro del equipo.
        </p>
      )}
      {requirementId === 'PEMP-EQ-II-06' && slot.id === 'door' && (
        <p className="acc-meta">
          Fotografíe de forma completa la zona de acceso al canastillo, procurando que se observe
          claramente la puerta, barra o elemento de cierre.
        </p>
      )}
      {slot.id === 'anchor-photo' && (
        <p className="acc-meta">
          Fotografíe el punto de anclaje y su relación física con la canastilla/plataforma.
        </p>
      )}
      {slot.id === 'plan-photo' && (
        <p className="acc-meta">
          Procure que se observe la portada o primera página del plan y su ubicación dentro del
          equipo.
        </p>
      )}
      {requirementId === 'PEMP-EQ-IV-15' && (
        <p className="acc-meta">
          Procure que la fotografía muestre claramente el equipo y, cuando sea posible, su etiqueta
          de identificación.
        </p>
      )}
      <input
        id={id}
        type="file"
        disabled={busy}
        accept={
          slot.format === 'pdf'
            ? '.pdf'
            : slot.format === 'image'
              ? '.jpg,.jpeg,.png'
              : '.pdf,.jpg,.jpeg,.png'
        }
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => {
          void receive(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {busy && <p role="status">Preparando archivo… Espera a que aparezca su nombre.</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className="acc-error">
          {error}
        </p>
      )}
      {evidence && (
        <div className="acc-file">
          <p role="status">
            {evidence.externalFileId
              ? 'Archivo guardado en Drive.'
              : 'Archivo adjuntado en esta sesión. Pendiente de guardar y enviar.'}
          </p>
          <strong>
            {evidence.mimeType === 'application/pdf' ? 'PDF · ' : ''}
            {evidence.filename}
          </strong>
          <span>
            {(evidence.size / 1024).toFixed(1)} KB · {evidence.mimeType} · v{evidence.version}
          </span>
          {url && evidence.mimeType.startsWith('image/') && (
            <img src={url} alt={`Vista previa: ${evidence.filename}`} />
          )}
          <div className="acc-actions">
            {url && (
              <a className="text-link" href={url} download={evidence.filename}>
                Descargar archivo
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                void removeEvidence(recordId, evidence.archivoId).catch((e: unknown) =>
                  setError(e instanceof Error ? e.message : 'No se pudo retirar la evidencia.'),
                );
              }}
            >
              Retirar evidencia
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

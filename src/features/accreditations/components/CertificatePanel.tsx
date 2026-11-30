import { useState } from 'react';
import type { Accreditation } from '../domain/models';
import { downloadCertificate } from './downloadCertificate';
export function CertificatePanel({ record }: { record: Accreditation }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (record.status !== 'Acreditado' || !record.code || !record.validity) return null;
  const expired = record.validity.expiresAt! < new Date().toISOString();
  async function download() {
    setBusy(true);
    setError('');
    try {
      await downloadCertificate(record.id, record.code!);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descargar el certificado.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="acc-finalize" aria-label="Certificado del equipo">
      <div>
        <h3>{expired ? 'Acreditación vencida' : 'Equipo acreditado'}</h3>
        <p>
          <strong>{record.code}</strong>
        </p>
        <p>
          Vencimiento:{' '}
          {new Date(record.validity.expiresAt!).toLocaleDateString('es-PE', {
            timeZone: 'America/Lima',
          })}
          . Vigencia: un año desde la aprobación.
        </p>
        {expired && (
          <p className="acc-error">
            La acreditación venció. No se puede descargar como documento vigente.
          </p>
        )}
        {error && (
          <p className="acc-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <button className="button primary" disabled={busy || expired} onClick={() => void download()}>
        {busy ? 'Descargando…' : 'Descargar documento de acreditación'}
      </button>
    </section>
  );
}

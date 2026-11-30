import { useState } from 'react';
import { Link } from 'react-router';
import { altinaAgent } from '../services/session';
import { PersistenceNotice } from './PersistenceBoundary';
import { usePersistenceStatus } from './usePersistenceStatus';
export function AltinaSettings() {
  const status = usePersistenceStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const enabled = altinaAgent.enabled();
  async function change() {
    setBusy(true);
    setMessage('');
    try {
      await altinaAgent.configure(!enabled);
      setMessage('Configuración guardada. Se aplicará a los próximos envíos.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'No se pudo guardar la configuración.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page acc-page">
      <Link to="/administracion" className="text-link">
        Volver a Administración
      </Link>
      <p className="eyebrow">ADMINISTRACIÓN</p>
      <h1>Altina</h1>
      <p>Agente de Prevalidación TEA</p>
      <PersistenceNotice />
      <section className="acc-review-data">
        <h2>
          {status.phase === 'ready'
            ? enabled
              ? 'ALTINA ACTIVADA'
              : 'ALTINA DESACTIVADA'
            : 'Configuración pendiente de conexión'}
        </h2>
        <p>
          La configuración se aplica automáticamente al enviar expedientes de equipos PEMP. Las
          decisiones de acreditación corresponden al revisor humano.
        </p>
        <button
          className="button primary"
          aria-pressed={enabled}
          disabled={
            busy || status.phase !== 'ready' || !status.actor?.canReviewPilot || !status.canWrite
          }
          onClick={() => void change()}
        >
          {busy ? 'Guardando…' : enabled ? 'DESACTIVAR ALTINA' : 'ACTIVAR ALTINA'}
        </button>
        {!status.actor?.canReviewPilot && (
          <p className="acc-notice">
            Conecta la cuenta administradora autorizada para cambiar la configuración.
          </p>
        )}
        {message && <p role="status">{message}</p>}
      </section>
    </div>
  );
}

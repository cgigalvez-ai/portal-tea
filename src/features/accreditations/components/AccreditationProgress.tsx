import { useEffect, useState } from 'react';
import { persistence } from '../services/session';
import { usePersistenceStatus } from './usePersistenceStatus';
export function AccreditationProgress({ id }: { id: string }) {
  usePersistenceStatus();
  const phase = persistence.certificateState(id);
  const [message, setMessage] = useState('');
  if (!phase && !message) return null;
  const active = phase === 'processing' || phase === 'checking';
  return (
    <section className="acc-accreditation-progress" aria-label="Estado de la acreditación">
      <p role={phase === 'uncertain' ? 'alert' : 'status'}>
        {phase === 'processing'
          ? 'Procesando acreditación…'
          : phase === 'checking'
            ? 'Comprobando el resultado en el servidor…'
            : phase === 'uncertain'
              ? 'No se pudo confirmar el resultado de la acreditación.'
              : message}
      </p>
      {active && <progress aria-label="Procesamiento de acreditación" />}
      {phase === 'processing' && <SlowOperationNotice />}
      {phase === 'uncertain' && (
        <button
          onClick={() => {
            setMessage('');
            void persistence
              .reconcileCertificate(id)
              .then((approved) =>
                setMessage(
                  approved
                    ? 'Equipo acreditado. Certificado disponible para descargar.'
                    : 'Todavía no consta una acreditación. Puedes reintentar la operación.',
                ),
              )
              .catch(() =>
                setMessage(
                  'No se pudo contactar con el servidor. Comprueba la conexión y vuelve a comprobar el resultado.',
                ),
              );
          }}
        >
          Comprobar resultado
        </button>
      )}
      {phase === 'uncertain' && message && <p role="alert">{message}</p>}
      {!phase && message && <button onClick={() => setMessage('')}>Cerrar aviso</button>}
    </section>
  );
}

function SlowOperationNotice() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(timer);
  }, []);
  return slow ? (
    <p className="acc-meta" role="status">
      La operación está tardando más de lo habitual. Espera mientras se validan las evidencias y se
      registra el certificado.
    </p>
  ) : null;
}

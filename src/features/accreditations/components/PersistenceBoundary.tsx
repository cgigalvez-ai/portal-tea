import { useEffect } from 'react';
import { usePersistenceStatus } from './usePersistenceStatus';
import type { ReactNode } from 'react';
import { persistence } from '../services/session';
export function PersistenceBoundary({ children }: { children: ReactNode }) {
  const status = usePersistenceStatus();
  useEffect(() => {
    const url = new URL(window.location.href);
    const ticket = url.searchParams.get('conexion');
    if (ticket) {
      url.searchParams.delete('conexion');
      window.history.replaceState(
        window.history.state,
        '',
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
    void persistence.initialize(ticket ?? undefined);
    const warn = (event: BeforeUnloadEvent) => {
      if (persistence.hasUnsavedChanges()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  if (status.phase === 'ready' || status.phase === 'local') return children;
  return (
    <div className="page acc-page">
      <p className="acc-notice" role={status.phase === 'error' ? 'alert' : 'status'}>
        {status.message}
      </p>
      {status.phase === 'error' && (
        <button onClick={() => void persistence.retry()}>Reintentar carga</button>
      )}
      <a className="text-link" href="http://localhost:3000/" target="_blank" rel="noreferrer">
        Configurar conexión Google
      </a>
    </div>
  );
}
export function PersistenceNotice() {
  const status = usePersistenceStatus();
  return (
    <p className="acc-notice" role="status">
      {status.message}
      {status.phase === 'local' || !status.canWrite ? (
        <>
          {' '}
          <a className="text-link" href="http://localhost:3000/" target="_blank" rel="noreferrer">
            Conectar Google
          </a>
        </>
      ) : null}
    </p>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router';
import { X } from 'lucide-react';

export function SubmissionProgress({ corrections = false }: { corrections?: boolean }) {
  return (
    <div className="acc-submission-progress" aria-busy="true">
      <strong role="status">{corrections ? 'ENVIANDO CORRECCIONES' : 'ENVIANDO EXPEDIENTE'}</strong>
      <p>Guardando información y cargando evidencias…</p>
      <progress aria-label="Enviando expediente" />
    </div>
  );
}

export function PendingSubmissionGuard({ pending }: { pending: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      pending &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (blocker.state === 'blocked' && !node?.open) node?.showModal();
    if (blocker.state !== 'blocked' && node?.open) node.close();
  }, [blocker.state]);
  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);
  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset();
  };
  return (
    <dialog
      ref={dialog}
      className="acc-exit-dialog"
      aria-labelledby="pending-send-title"
      onCancel={(e) => {
        e.preventDefault();
        stay();
      }}
    >
      <button
        className="acc-dismiss"
        type="button"
        aria-label="Cerrar y continuar con el registro"
        onClick={stay}
      >
        <X size={18} />
      </button>
      <h2 id="pending-send-title">Registro pendiente de envío</h2>
      <p>Aún no has enviado este registro a evaluación. ¿Deseas salir?</p>
      <div className="acc-actions">
        <button className="button primary" onClick={stay}>
          Continuar con el registro
        </button>
        <button
          onClick={() => {
            if (blocker.state === 'blocked') blocker.proceed();
          }}
        >
          Salir sin enviar
        </button>
      </div>
    </dialog>
  );
}

export function SubmissionToast({
  onClose,
  message = 'Registro enviado correctamente a revisión documental.',
}: {
  onClose: () => void;
  message?: string;
}) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(onClose, 5000);
    return () => clearTimeout(timer);
  }, [paused, onClose]);
  return (
    <aside
      className="acc-send-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
    >
      <p role="status">{message}</p>
      <button className="acc-dismiss" onClick={onClose} aria-label="Cerrar confirmación de envío">
        <X size={18} />
      </button>
      <button onClick={onClose}>Cerrar</button>
    </aside>
  );
}

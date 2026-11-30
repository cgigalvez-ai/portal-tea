import { useEffect, useRef, useState, type ReactNode } from 'react';
export function AccreditationConfirmation({
  busy,
  blocked,
  onConfirm,
  onCancel,
  children,
  operator = false,
  validityText,
}: {
  operator?: boolean;
  validityText?: string;
  busy: boolean;
  blocked: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="acc-exit-dialog acc-confirm-dialog"
      aria-labelledby="accredit-confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="accredit-confirm-title">
        {operator ? 'Confirmar acreditación del operador' : 'Confirmar acreditación'}
      </h2>
      <label className="acc-checkbox-label">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        {operator
          ? 'He revisado los datos, el certificado y la compatibilidad con los equipos seleccionados.'
          : 'He revisado el cumplimiento de requisitos.'}
      </label>
      <p className="acc-meta">
        {operator
          ? validityText
          : 'Vigencia de un año desde la aprobación. La presentación acreditada quedará bloqueada.'}
      </p>
      <div className="acc-actions">
        <button disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="button primary"
          disabled={busy || blocked || !confirmed}
          onClick={onConfirm}
        >
          {busy
            ? 'Procesando acreditación…'
            : operator
              ? 'Confirmar acreditación del operador'
              : 'Confirmar acreditación y generar certificado'}
        </button>
      </div>
      {children}
    </dialog>
  );
}

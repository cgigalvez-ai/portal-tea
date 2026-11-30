import { useEffect, useRef } from 'react';
export function EquipmentHistoryConfirmation({
  open,
  onContinue,
  onCancel,
  onDismiss,
}: {
  open: boolean;
  onContinue: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node.showModal();
    return () => {
      node.close();
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="acc-exit-dialog"
      aria-labelledby="equipment-history-title"
      aria-describedby="equipment-history-description"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      <h2 id="equipment-history-title">Este equipo ya tiene un registro anterior.</h2>
      <p id="equipment-history-description">¿Deseas continuar con un nuevo expediente?</p>
      <div className="acc-actions">
        <button type="button" className="button primary" onClick={onContinue}>
          Continuar
        </button>
        <button type="button" onClick={onCancel}>
          Cancelar registro
        </button>
      </div>
    </dialog>
  );
}

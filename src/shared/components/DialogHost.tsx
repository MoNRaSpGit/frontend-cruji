import { useEffect, useState } from "react";
import { closeDialog, subscribeDialogs, type DialogRequest } from "../state/dialog";

// Dibuja nuestros carteles (confirmar / avisar) con el mismo estilo de los demas
// modales de CRUJI. Si llegan varios, se muestran de a uno.
export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  useEffect(() => subscribeDialogs(setQueue), []);
  const current = queue[0];
  if (!current) return null;

  function answer(accepted: boolean) {
    if (current.kind === "confirm") current.resolve(accepted);
    else current.resolve();
    closeDialog(current);
  }

  return (
    <div className="modal-backdrop dialog-backdrop" onClick={() => answer(false)}>
      <div className="modal dialog-card" role="alertdialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
        <p className="dialog-message">{current.message}</p>
        {current.kind === "confirm" ? (
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => answer(false)}>
              {current.cancelLabel}
            </button>
            <button type="button" className="btn primary" autoFocus onClick={() => answer(true)}>
              {current.confirmLabel}
            </button>
          </div>
        ) : (
          <div className="modal-actions">
            <button type="button" className="btn primary" autoFocus onClick={() => answer(true)}>
              Entendido
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

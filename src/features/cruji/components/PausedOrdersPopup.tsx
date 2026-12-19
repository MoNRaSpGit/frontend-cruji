import { useState } from "react";
import { askConfirm } from "../../../shared/state/dialog";
import { discardPausedOrder, usePausedOrders, type PausedOrder } from "../cruji.paused";

// Aviso flotante de pedidos en pausa (19/12/2026, pedido de la clienta): sale como una notificacion,
// abajo a la derecha, en CUALQUIER pestaña, y queda ahi hasta que se retome (o se descarte) cada pedido.
// Se puede achicar a un globito, pero no cerrar: un pedido en pausa no se tiene que olvidar.
export function PausedOrdersPopup({ onResume }: { onResume: (id: string) => void }) {
  const paused = usePausedOrders();
  const [minimized, setMinimized] = useState(false);
  if (paused.length === 0) return null;

  async function discard(item: PausedOrder) {
    if (!(await askConfirm(`¿Descartar el pedido en pausa de ${item.clientName.trim() || "sin nombre"}? No se guarda en ningún lado.`, { confirmLabel: "Sí, descartar", cancelLabel: "No" }))) return;
    discardPausedOrder(item.id);
  }

  if (minimized) {
    return (
      <button type="button" className="paused-pop paused-pop-mini" onClick={() => setMinimized(false)} aria-label="Ver pedidos en pausa">
        ⏸ {paused.length} en pausa
      </button>
    );
  }

  return (
    <aside className="paused-pop" role="status" aria-live="polite">
      <div className="paused-pop-head">
        <b>⏸ {paused.length === 1 ? "Pedido en pausa" : `${paused.length} pedidos en pausa`}</b>
        <button type="button" className="paused-pop-min" onClick={() => setMinimized(true)} aria-label="Achicar">
          —
        </button>
      </div>
      <div className="paused-pop-list">
        {paused.map((item, index) => {
          const total = item.lines.reduce((sum, line) => sum + line.price * line.qty, 0);
          const units = item.lines.reduce((sum, line) => sum + line.qty, 0);
          const minutes = Math.max(0, Math.round((Date.now() - item.at) / 60000));
          return (
            <div key={item.id} className="paused-item">
              <div className="paused-info">
                <b>{item.clientName.trim() || "Pedido " + (index + 1)}</b>
                <span className="hint">
                  {units} {units === 1 ? "producto" : "productos"} · $ {Math.round(total).toLocaleString("es-UY")} · hace {minutes < 1 ? "un momento" : minutes + " min"}
                </span>
              </div>
              <button type="button" className="btn primary small" onClick={() => onResume(item.id)}>
                ▶ Retomar
              </button>
              <button type="button" className="btn small" aria-label="Descartar" onClick={() => void discard(item)}>
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

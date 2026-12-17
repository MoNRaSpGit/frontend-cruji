import { useState } from "react";
import { PRINTING_ENABLED } from "../cruji.features";
import { ProfitStat } from "../components/ProfitStat";
import { LineText } from "../components/LineText";
import { EditOrderModal } from "../components/EditOrderModal";
import { PrintModal } from "../components/PrintModal";
import { cancelOrder, markDelivered, markSent, useCruji } from "../cruji.store";
import { isSameDay, money, timeOf } from "../cruji.format";
import { localTotal } from "../cruji.menu";
import type { Order } from "../cruji.types";

// Pedidos en modo simple (17/12/2026): lista de pedidos de hoy, cada uno con un boton de
// estado. Al tocarlo avanza: En preparacion > Enviado > Entregado.
const STEP_LABEL = { aceptado: "En preparación", en_camino: "Enviado", entregado: "Entregado" } as const;
const STEP_NEXT = { aceptado: "Tocá para marcar Enviado", en_camino: "Tocá para marcar Entregado", entregado: "" } as const;

export function PedidosSimpleScreen() {
  const { orders, register } = useCruji();
  const [editing, setEditing] = useState<Order | null>(null);
  const [ticket, setTicket] = useState<Order | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);

  const inShift = (iso: string) => (register ? iso >= register.openedAt : isSameDay(iso));
  const today = orders
    .filter((order) => inShift(order.createdAt) && order.status !== "rechazado" && order.status !== "por_aceptar")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number);
  const income = today.reduce((sum, order) => sum + localTotal(order), 0);
  const profit = today.reduce((sum, order) => sum + (localTotal(order) - (order.cost ?? 0)), 0);

  function advance(order: Order) {
    if (order.status === "aceptado") markSent(order.id);
    else if (order.status === "en_camino") markDelivered(order.id);
  }

  return (
    <section className="psimple">
      <h2>Pedidos de hoy</h2>
      <div className="panel-top psimple-top">
        <div className="stat hero">
          <span>Plata que va entrando</span>
          <b>{money(income)}</b>
          <small>{today.length} {today.length === 1 ? "pedido" : "pedidos"}</small>
        </div>
        <ProfitStat profit={profit} />
      </div>

      <div className="pcards">
        {today.length === 0 && <p className="empty">Todavía no hay pedidos hoy.</p>}
        {today.map((order) => {
          const step = order.status === "aceptado" || order.status === "en_camino" || order.status === "entregado" ? order.status : "aceptado";
          const done = step === "entregado";
          return (
            <article key={order.id} className={"pcard " + step}>
              <header className="pcard-head">
                <div>
                  <b className="pcard-num">#{order.number}</b>
                  <span className="pcard-name">{order.clientName || "Sin nombre"}</span>
                </div>
                <span className="pcard-time">{timeOf(order.createdAt)}</span>
              </header>

              <ul className="pcard-lines">
                {order.lines.map((line) => (
                  <li key={line.name + (line.note ?? "")}>
                    <b className="pcard-qty">{line.qty}×</b>
                    <span>
                      <LineText line={line} />
                      {line.note ? <small className="pcard-note">📝 {line.note}</small> : null}
                    </span>
                  </li>
                ))}
              </ul>

              {(order.address || order.phone || order.note) && (
                <div className="pcard-meta">
                  {order.address && <span>📍 {order.address}</span>}
                  {order.phone && <span>📞 {order.phone}</span>}
                  {order.note && <span>📝 {order.note}</span>}
                </div>
              )}

              <footer className="pcard-foot">
                <b className="pcard-total">{money(localTotal(order))}</b>
                <button type="button" className={"status-btn " + step} disabled={done} onClick={() => advance(order)}>
                  {STEP_LABEL[step]}
                  {!done && <small>{STEP_NEXT[step]}</small>}
                </button>
              </footer>

              <div className="pcard-actions">
                {confirmCancel === order.id ? (
                  <>
                    <span className="hint">¿Anular el pedido #{order.number}?</span>
                    <span className="row">
                      <button type="button" className="btn small danger" onClick={() => { cancelOrder(order.id); setConfirmCancel(null); }}>
                        Sí, anular
                      </button>
                      <button type="button" className="btn small" onClick={() => setConfirmCancel(null)}>
                        No
                      </button>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="row">
                      {!done && (
                        <button type="button" className="btn small" onClick={() => setEditing(order)}>
                          ✎ Editar
                        </button>
                      )}
                      {PRINTING_ENABLED && (
                        <button type="button" className="btn small" onClick={() => setTicket(order)}>
                          🖨 Reimprimir
                        </button>
                      )}
                    </span>
                    {!done && (
                      <button type="button" className="link-danger" onClick={() => setConfirmCancel(order.id)}>
                        Anular
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {editing && <EditOrderModal order={editing} onClose={() => setEditing(null)} />}
      {ticket && <PrintModal order={ticket} autoPrint={false} onClose={() => setTicket(null)} />}
    </section>
  );
}

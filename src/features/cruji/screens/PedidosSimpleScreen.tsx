import { useState } from "react";
import { ProfitStat } from "../components/ProfitStat";
import { LineText } from "../components/LineText";
import { EditOrderModal } from "../components/EditOrderModal";
import { cancelOrder, markDelivered, markSent, useCruji } from "../cruji.store";
import { isSameDay, money, timeOf } from "../cruji.format";
import { localTotal } from "../cruji.menu";
import type { Order } from "../cruji.types";

// Pedidos en modo simple (17/12/2026): lista de pedidos de hoy, cada uno con un boton de
// estado. Al tocarlo avanza: En preparacion > Enviado > Entregado.
const STEP_LABEL = { aceptado: "En preparación", en_camino: "Enviado", entregado: "Entregado" } as const;

export function PedidosSimpleScreen() {
  const { orders, register } = useCruji();
  const [editing, setEditing] = useState<Order | null>(null);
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
    <section>
      <h2>Pedidos de hoy</h2>
      <div className="panel-top">
        <div className="stat hero">
          <span>Plata que va entrando</span>
          <b>{money(income)}</b>
          <small>{today.length} pedidos</small>
        </div>
        <ProfitStat profit={profit} />
      </div>
      <div className="moves">
        {today.length === 0 && <p className="empty">Todavía no hay pedidos hoy.</p>}
        {today.map((order) => {
          const step = order.status === "aceptado" || order.status === "en_camino" || order.status === "entregado" ? order.status : "aceptado";
          const done = step === "entregado";
          return (
            <div key={order.id} className="move open">
              <div className="row between">
                <b>
                  Pedido #{order.number} · {order.clientName || "Sin nombre"}
                </b>
                <span className="hint">{timeOf(order.createdAt)}</span>
              </div>
              <ul className="order-lines">
                {order.lines.map((line) => (
                  <li key={line.name + (line.note ?? "")}>
                    <b>{line.qty} ×</b> <LineText line={line} />
                    {line.note ? <div className="cart-note">📝 {line.note}</div> : null}
                  </li>
                ))}
              </ul>
              {order.address && <p className="address">📍 {order.address}</p>}
              {order.phone && <p className="hint">📞 {order.phone}</p>}
              {order.note && <p className="note">📝 {order.note}</p>}
              <div className="row between">
                <b>{money(localTotal(order))}</b>
                <button type="button" className={"status-btn " + step} disabled={done} onClick={() => advance(order)}>
                  {STEP_LABEL[step]}
                </button>
              </div>
              {!done && (
                <div className="row between">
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
                      <button type="button" className="btn small" onClick={() => setEditing(order)}>
                        ✎ Editar
                      </button>
                      <button type="button" className="link-danger" onClick={() => setConfirmCancel(order.id)}>
                        Anular pedido
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {editing && <EditOrderModal order={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

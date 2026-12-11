import { LineText } from "./LineText";
import { useState } from "react";
import { EditOrderModal } from "./EditOrderModal";
import { acceptOrder, rejectOrder } from "../cruji.store";
import { money, timeOf } from "../cruji.format";
import type { Order } from "../cruji.types";

// Avisos de pedidos de mesa y de la web: chiquitos, no bloquean la pantalla y se apilan
// (el mas viejo arriba). Al tocar uno se abre su detalle para aceptar, editar o rechazar.
// Pedido de la web (11/12/2026): lo hizo el cliente desde la web de pedidos; al aceptarlo
// queda cargado como cualquier otro pedido, sin tipearlo (y se puede editar antes).
export function IncomingOrders({ orders }: { orders: Order[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = orders.find((order) => order.id === openId) ?? null;
  const [editing, setEditing] = useState<Order | null>(null);

  return (
    <>
      <div className="incoming-stack">
        {orders.map((order) => (
          <button key={order.id} type="button" className={order.channel === "web" ? "incoming-toast web" : "incoming-toast"} onClick={() => setOpenId(order.id)}>
            <span className="incoming-bell">{order.channel === "web" ? "🌐" : "🔔"}</span>
            <span className="incoming-text">
              <b>{order.channel === "web" ? "Pedido desde la web · " + (order.clientName || "") : "Mesa " + order.table}</b>
              <small>
                Pedido #{order.number} · {timeOf(order.createdAt)} · {money(order.total)}
              </small>
            </span>
          </button>
        ))}
      </div>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpenId(null)}>
          <div className="modal incoming" onClick={(event) => event.stopPropagation()}>
            <div className="row between">
              <p className="incoming-tag">{open.channel === "web" ? "Pedido desde la web" : "Pedido de mesa"}</p>
              <button type="button" className="btn small" onClick={() => setOpenId(null)}>
                ✕
              </button>
            </div>
            <h2>
              {open.channel === "web" ? open.clientName || "Cliente" : "Mesa " + open.table} · Pedido #{open.number}
            </h2>
            <p className="hint">Enviado a las {timeOf(open.createdAt)}</p>
            {open.channel === "web" && (
              <p className="note">
                {open.kind === "delivery" ? "🛵 Delivery a: " + (open.address || "(sin dirección)") : "🏪 Retira en el local"}
              </p>
            )}
            <ul className="incoming-list">
              {open.lines.map((line) => (
                <li key={line.name}>
                  <b>{line.qty} ×</b> <LineText line={line} />
                </li>
              ))}
            </ul>
            {open.note && <p className="note">📝 {open.note}</p>}
            <div className="cart-total">
              <span>Total</span>
              <b>{money(open.total)}</b>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  acceptOrder(open.id);
                  setOpenId(null);
                }}
              >
                ✓ Aceptar
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEditing(open);
                  setOpenId(null);
                }}
              >
                ✎ Editar
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  rejectOrder(open.id);
                  setOpenId(null);
                }}
              >
                Rechazar
              </button>
            </div>
          </div>
        </div>
      )}
      {editing && <EditOrderModal order={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

import { useState } from "react";
import { DAY_CUTOFF_HOUR, money, timeOf } from "../cruji.format";
import { localTotal } from "../cruji.menu";
import { askConfirm, showNotice } from "../../../shared/state/dialog";
import { markDelivered, renameCourier, useCruji } from "../cruji.store";
import { setCourierActive, setCourierChange, useCourierDuty } from "../cruji.duty";
import { PRINTING_ENABLED } from "../cruji.features";
import { printCourierClosing, type CourierClosing } from "../cruji.print";
import type { Courier, Order } from "../cruji.types";

// Pestaña "Deliveries" (18/12/2026, pedido explicito). Hay 3 repartidores con nombre editable.
// Asi trabaja Cruji (distinto de EME): al EMPEZAR se le da al delivery una plata (caja inicial),
// reparte todo el dia y al FINALIZAR se cuenta: devuelve caja inicial + efectivo de sus pedidos.
// - "Activo hoy": se activa a los que vinieron a trabajar; solo esos se ofrecen al mandar un pedido
//   (Pedidos > Delivery > Mandar con). Al otro dia hay que volver a activarlos.
// - "Caja inicial": la plata que se le dio al empezar.
// - Sus pedidos: los que le mandaron y todavia no finalizo (en camino o entregados hoy).
// - "Tiene que devolver" = caja inicial + efectivo cobrado de sus pedidos. El envio es plata del
//   repartidor (localTotal lo descuenta); los pedidos con POS/transferencia/cuenta no traen plata.
// - "Finalizar": marca entregado lo que siga en camino, imprime el ticket de cierre, lo anota en el
//   historial de hoy y desactiva al delivery (caja inicial vuelve a $0).
// El historial y los pedidos ya rendidos se guardan en este equipo (localStorage).
const SETTLED_KEY = "cruji-delivery-settled-"; // ids de pedido ya rendidos por ese repartidor (el numero se repite entre cajas)
const HISTORY_KEY = "cruji-delivery-history";

const PAYMENT_LABEL = { efectivo: "Efectivo", tarjeta: "POS", cuenta: "Cuenta", transferencia: "Transferencia" } as const;

// Una salida ya cerrada ("Volvió"): foto de lo que paso, para el historial.
type TripRecord = {
  id: string;
  courierId: number;
  courierName: string;
  at: number; // cuando toco "Volvió"
  change: number; // caja inicial del delivery
  cash: number; // efectivo cobrado de sus pedidos
  orders: { id: string; number: number; name: string; total: number; payment: Order["payment"] }[];
};

function readSettled(courierId: number): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SETTLED_KEY + courierId) || "[]");
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === "string") : [];
  } catch {
    return [];
  }
}

// Cierres de delivery (Finalizar) desde un momento dado: los usa el cierre de caja (Pedidos).
export function deliveryClosingsSince(fromMs: number): TripRecord[] {
  return readHistory()
    .filter((item) => item.at >= fromMs)
    .sort((a, b) => a.at - b.at);
}

function readHistory(): TripRecord[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as TripRecord[]).filter((item) => item && typeof item.at === "number" && Array.isArray(item.orders)) : [];
  } catch {
    return [];
  }
}

function writeValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Sin storage: no se guarda, pero la cuenta se sigue viendo.
  }
}

// Inicio del dia comercial actual (corta a las 5 am).
function startOfBusinessDay() {
  const cutoffMs = DAY_CUTOFF_HOUR * 60 * 60 * 1000;
  const shifted = new Date(Date.now() - cutoffMs);
  shifted.setHours(0, 0, 0, 0);
  return shifted.getTime() + cutoffMs;
}

const cashOf = (order: Order) => (order.payment === "efectivo" ? localTotal(order) : 0);

// Pedidos de la salida actual de un repartidor: los que van en camino y los ya entregados hoy que
// todavia no se rindieron con "Volvió". Exportado para que Pedidos y el cierre de caja usen lo mismo.
export function tripOf(courierId: number, orders: Order[]): Order[] {
  const settled = readSettled(courierId);
  const dayStart = startOfBusinessDay();
  return orders
    .filter((order) => order.courierId === courierId)
    .filter((order) => !settled.includes(order.id))
    .filter((order) => order.status === "en_camino" || (order.status === "entregado" && order.deliveredAt !== null && new Date(order.deliveredAt).getTime() >= dayStart))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
}

export function closingOf(record: TripRecord): CourierClosing {
  return {
    courierName: record.courierName,
    at: record.at,
    initialCash: record.change,
    cash: record.cash,
    orders: record.orders.map((order) => ({ number: order.number, name: order.name, total: order.total, payment: order.payment }))
  };
}

function CourierCard({ courier, orders, onChanged }: { courier: Courier; orders: Order[]; onChanged: () => void }) {
  const duty = useCourierDuty();
  const active = duty.isActive(courier.id);
  const change = duty.changeOf(courier.id);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(courier.name);
  const [changeDraft, setChangeDraft] = useState<string | null>(null);
  const trip = tripOf(courier.id, orders);
  const cash = trip.reduce((sum, order) => sum + cashOf(order), 0);
  const onTheRoad = trip.some((order) => order.status === "en_camino");

  async function saveName() {
    const clean = nameDraft.trim();
    setEditingName(false);
    if (!clean || clean === courier.name) {
      setNameDraft(courier.name);
      return;
    }
    await renameCourier(courier.id, clean);
  }

  function toggleActive() {
    if (active && trip.length > 0) {
      void showNotice(courier.name + " todavía tiene pedidos sin rendir. Primero tocá \"Volvió ✓\".");
      return;
    }
    if (active) setCourierChange(courier.id, 0);
    setCourierActive(courier.id, !active);
  }

  function saveChange(text: string) {
    const value = Number(text.replace(/[^\d]/g, ""));
    setChangeDraft(null);
    setCourierChange(courier.id, Number.isFinite(value) ? value : 0);
  }

  async function finishTrip() {
    const road = trip.filter((order) => order.status === "en_camino");
    const question = "Finalizar a " + courier.name + "? Tiene que devolver " + money(change + cash) + (road.length > 0 ? (road.length === 1 ? " y se marca como entregado 1 pedido" : " y se marcan como entregados " + road.length + " pedidos") : "") + ".";
    if (!(await askConfirm(question, { confirmLabel: "Sí, finalizar", cancelLabel: "Todavía no" }))) return;
    const record: TripRecord = {
      id: String(Date.now()) + "-" + courier.id,
      courierId: courier.id,
      courierName: courier.name,
      at: Date.now(),
      change,
      cash,
      orders: trip.map((order) => ({ id: order.id, number: order.number, name: order.clientName || order.address || "Delivery", total: localTotal(order), payment: order.payment }))
    };
    writeValue(HISTORY_KEY, JSON.stringify([...readHistory(), record].slice(-300)));
    road.forEach((order) => markDelivered(order.id));
    writeValue(SETTLED_KEY + courier.id, JSON.stringify([...readSettled(courier.id), ...trip.map((order) => order.id)].slice(-300)));
    setCourierChange(courier.id, 0);
    setCourierActive(courier.id, false);
    onChanged();
    // El ticket de cierre sale al finalizar; si la impresora falla, igual queda finalizado y se puede reimprimir del historial.
    if (PRINTING_ENABLED) {
      printCourierClosing(closingOf(record)).catch((error) => void showNotice(error instanceof Error ? error.message : "No se pudo imprimir el ticket."));
    }
  }

  return (
    <section className={active ? "deliv-card" : "deliv-card deliv-off"}>
      <div className="row between">
        {editingName ? (
          <form
            className="deliv-name-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void saveName();
            }}
          >
            <input autoFocus value={nameDraft} maxLength={40} onChange={(event) => setNameDraft(event.target.value)} onBlur={() => void saveName()} />
          </form>
        ) : (
          <h3>
            🛵 {courier.name}{" "}
            <button type="button" className="deliv-edit-btn" aria-label={"Cambiar el nombre de " + courier.name} onClick={() => { setNameDraft(courier.name); setEditingName(true); }}>
              ✎
            </button>
          </h3>
        )}
        <button type="button" className={active ? "deliv-switch on" : "deliv-switch"} aria-pressed={active} onClick={toggleActive}>
          {active ? "Activo hoy" : "No vino"}
        </button>
      </div>

      {!active ? (
        <p className="hint">Activalo cuando venga a trabajar para poder mandarle pedidos.</p>
      ) : (
        <>
          <span className={onTheRoad ? "deliv-pill road" : "deliv-pill home"}>{onTheRoad ? "En la calle" : "En el local"}</span>

          <label className="deliv-change">
            <span>Caja inicial del delivery</span>
            <input
              inputMode="numeric"
              placeholder="$ 0"
              value={changeDraft ?? (change ? String(change) : "")}
              onChange={(event) => setChangeDraft(event.target.value.replace(/[^\d]/g, ""))}
              onBlur={(event) => saveChange(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") (event.target as HTMLInputElement).blur();
              }}
            />
          </label>

          {trip.length === 0 ? (
            <p className="hint">Sin pedidos todavía. Mandale uno desde Pedidos (Delivery → Mandar con {courier.name}). Poné arriba la plata con la que sale.</p>
          ) : (
            <ul className="deliv-orders">
              {trip.map((order) => (
                <li key={order.id}>
                  <span className="deliv-name">
                    <b>#{order.number}</b> {order.clientName || order.address || "Delivery"} {order.status === "entregado" && <span className="deliv-done">entregado ✓</span>}
                  </span>
                  <span className="deliv-amount">
                    {money(localTotal(order))}
                    <small className={order.payment === "efectivo" ? "deliv-tag cash" : "deliv-tag other"}>{PAYMENT_LABEL[order.payment]}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="deliv-calc">
            <span>
              Caja inicial <b>{money(change)}</b> + efectivo de {trip.length} pedido{trip.length === 1 ? "" : "s"} <b>{money(cash)}</b>
            </span>
            <span className="deliv-bring">
              Tiene que devolver <strong>{money(change + cash)}</strong>
            </span>
          </div>

          <button type="button" className="btn primary" disabled={trip.length === 0 && change === 0} onClick={() => void finishTrip()}>
            Finalizar
          </button>
        </>
      )}
    </section>
  );
}

export function DeliveriesScreen() {
  const { orders, couriers } = useCruji();
  // Se vuelve a leer del storage cada vez que cambia algo en esta pantalla.
  const [, bump] = useState(0);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  const dayStart = startOfBusinessDay();
  const history = readHistory()
    .filter((item) => item.at >= dayStart)
    .sort((a, b) => a.at - b.at);
  const historyCash = history.reduce((sum, item) => sum + item.cash, 0);

  return (
    <div className="deliv">
      <h2>Deliveries</h2>
      <p className="hint">Activá a los que trabajan hoy y poné la caja inicial con la que salen. Al terminar, tocá Finalizar: te dice cuánto tiene que devolver. Tocá ✎ para cambiar un nombre.</p>
      {couriers.length === 0 && <p className="empty">No hay repartidores cargados.</p>}
      <div className="deliv-grid">
        {couriers.map((courier) => (
          <CourierCard key={courier.id} courier={courier} orders={orders} onChanged={() => bump((n) => n + 1)} />
        ))}
      </div>

      <h3 className="deliv-history-title">Historial de hoy</h3>
      {history.length === 0 ? (
        <p className="hint">Todavía no finalizó ningún delivery hoy. Cada uno que finalices queda anotado acá.</p>
      ) : (
        <div className="deliv-history">
          {history.map((item, index) => {
            const open = openHistoryId === item.id;
            return (
              <div key={item.id} className={open ? "deliv-trip open" : "deliv-trip"}>
                <button type="button" className="deliv-trip-head" onClick={() => setOpenHistoryId(open ? null : item.id)}>
                  <b>Cierre {index + 1}</b>
                  <span className="deliv-trip-who">🛵 {item.courierName}</span>
                  <span className="deliv-trip-time">finalizó {timeOf(new Date(item.at).toISOString())}</span>
                  <span className="deliv-trip-count">
                    {item.orders.length} pedido{item.orders.length === 1 ? "" : "s"}
                  </span>
                  <strong className="deliv-trip-money">{money(item.change + item.cash)}</strong>
                  <span className="deliv-trip-arrow">{open ? "▴" : "▾"}</span>
                </button>
                {open && (
                  <div className="deliv-trip-body">
                    <ul className="deliv-orders">
                      {item.orders.map((line) => {
                        const live = orders.find((order) => order.id === line.id);
                        return (
                          <li key={line.id}>
                            <span className="deliv-name">
                              <b>#{line.number}</b> {line.name} {live?.status === "rechazado" && <span className="deliv-cancelled">anulado después</span>}
                            </span>
                            <span className="deliv-amount">
                              {money(line.total)}
                              <small className={line.payment === "efectivo" ? "deliv-tag cash" : "deliv-tag other"}>{PAYMENT_LABEL[line.payment]}</small>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="hint">
                      Devolvió {money(item.change + item.cash)}: caja inicial {money(item.change)} + {money(item.cash)} en efectivo de sus pedidos.
                    </p>
                    {PRINTING_ENABLED && (
                      <button type="button" className="btn small" onClick={() => printCourierClosing(closingOf(item)).catch((error) => void showNotice(error instanceof Error ? error.message : "No se pudo imprimir el ticket."))}>
                        🖨 Reimprimir ticket
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div className="deliv-history-total">
            <span>
              {history.length} cierre{history.length === 1 ? "" : "s"} hoy · cobrado en efectivo
            </span>
            <strong>{money(historyCash)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

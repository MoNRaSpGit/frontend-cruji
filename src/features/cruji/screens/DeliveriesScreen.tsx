import { useEffect, useState } from "react";
import { DAY_CUTOFF_HOUR, money, timeOf } from "../cruji.format";
import { localTotal } from "../cruji.menu";
import { askConfirm } from "../../../shared/state/dialog";
import { markDelivered, useCruji } from "../cruji.store";
import type { Order } from "../cruji.types";

// Pestaña "Deliveries" (09/12/2026, pedido de la clienta): cada repartidor con sus
// pedidos, UNO POR UNO. En cada pedido en efectivo ella anota "Paga con" (el billete con
// el que va a pagar el cliente): el repartidor sale con el vuelto (billete - pedido) y
// tiene que TRAER ese billete completo (vuelto + pedido). No se suma el pedido encima.
// Ej.: pedido $210, paga con $500 -> sale con $290 de vuelto, trae $500.
// - Si no anota nada, el cliente paga justo: trae solo el pedido.
// - El costo de envio es plata del repartidor: no suma (localTotal lo descuenta).
// - Pedidos pagados con POS/transferencia no vuelven en efectivo: se ven, pero no traen plata.
// - "Volvió" cierra ESE pedido: lo marca entregado si seguia en camino, deja de contar y
//   queda en el Historial de hoy.
// "Paga con", pedidos rendidos e historial se guardan en este equipo (localStorage);
// si despues se quiere que lo vean todos los equipos, hay que pasarlo al servidor.

const CHANGE_KEY = "cruji-delivery-change-"; // version anterior (cambio por salida): solo se limpia
const PAYS_KEY = "cruji-delivery-pays"; // { [idPedido]: billete con el que paga el cliente }
const SETTLED_KEY = "cruji-delivery-settled-"; // ids de pedido ya rendidos por ese repartidor (el numero se repite entre cajas)
const HISTORY_KEY = "cruji-delivery-history";

const PAYMENT_LABEL = { efectivo: "Efectivo", tarjeta: "POS", cuenta: "Cuenta", transferencia: "Transferencia" } as const;

// Una salida ya cerrada ("Volvió"): foto de lo que paso, para el historial.
type TripRecord = {
  id: string;
  courierId: number;
  courierName: string;
  at: number; // cuando toco "Volvió"
  change: number;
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

function readHistory(): TripRecord[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as TripRecord[]).filter((item) => item && typeof item.at === "number" && Array.isArray(item.orders)) : [];
  } catch {
    return [];
  }
}

function readPays(): Record<string, number> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PAYS_KEY) || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) if (typeof value === "number" && Number.isFinite(value) && value > 0) clean[id] = value;
    return clean;
  } catch {
    return {};
  }
}

// Cuentas de UN pedido en efectivo: billete con el que paga el cliente (opcional).
// vuelto = lo que el local le da al repartidor para dar el cambio; trae = vuelto + pedido = el billete.
function payOf(order: Order, bill: number | undefined) {
  const price = cashOf(order);
  const valid = bill !== undefined && bill >= price;
  const vuelto = valid ? bill - price : 0;
  return { price, vuelto, bring: vuelto + price, tooLow: bill !== undefined && bill < price };
}

function writeValue(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Sin storage: no se guarda, pero la cuenta se sigue viendo.
  }
}

// Inicio del dia comercial actual (corta a las 5 am): lo entregado antes de esto
// no se cuenta como parte de la salida de hoy.
function startOfBusinessDay() {
  const cutoffMs = DAY_CUTOFF_HOUR * 60 * 60 * 1000;
  const shifted = new Date(Date.now() - cutoffMs);
  shifted.setHours(0, 0, 0, 0);
  return shifted.getTime() + cutoffMs;
}

function cashOf(order: Order) {
  return order.payment === "efectivo" ? localTotal(order) : 0;
}

// Pedidos de la salida actual de un repartidor: los que van en camino y los ya
// entregados hoy que todavia no se rindieron con "Volvió".
function tripOf(courierId: number, orders: Order[]): Order[] {
  const settled = readSettled(courierId);
  const dayStart = startOfBusinessDay();
  return orders
    .filter((order) => order.courierId === courierId)
    .filter((order) => !settled.includes(order.id))
    .filter((order) => order.status === "en_camino" || (order.status === "entregado" && order.deliveredAt !== null && new Date(order.deliveredAt).getTime() >= dayStart))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
}

export function DeliveriesScreen() {
  const { orders, couriers } = useCruji();
  // Se vuelve a leer del storage cada vez que cambia algo en esta pantalla.
  const [, bump] = useState(0);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  // Limpieza unica de la version anterior (cambio por salida): ya no se usa.
  useEffect(() => {
    couriers.forEach((courier) => writeValue(CHANGE_KEY + courier.id, null));
  }, [couriers]);

  function setBill(orderId: string, text: string) {
    const digits = text.replace(/[^\d]/g, "");
    const pays = readPays();
    if (digits === "" || Number(digits) <= 0) delete pays[orderId];
    else pays[orderId] = Number(digits);
    writeValue(PAYS_KEY, JSON.stringify(pays));
    bump((n) => n + 1);
  }

  // "Volvió" de UN pedido: lo marca entregado si seguia en camino, lo anota en el
  // historial y deja de contar.
  async function finishOrder(courierId: number, courierName: string, order: Order) {
    if (order.status === "en_camino" && !(await askConfirm("Marcar el pedido #" + order.number + " como entregado y cerrarlo?", { confirmLabel: "Sí, volvió", cancelLabel: "Todavía no" }))) return;
    const pays = readPays();
    const { price, vuelto } = payOf(order, pays[order.id]);
    const record: TripRecord = {
      id: String(Date.now()) + "-" + order.id,
      courierId,
      courierName,
      at: Date.now(),
      change: vuelto,
      cash: price,
      orders: [{ id: order.id, number: order.number, name: order.clientName || order.address || "Delivery", total: localTotal(order), payment: order.payment }]
    };
    writeValue(HISTORY_KEY, JSON.stringify([...readHistory(), record].slice(-300)));
    if (order.status === "en_camino") markDelivered(order.id);
    writeValue(SETTLED_KEY + courierId, JSON.stringify([...readSettled(courierId), order.id].slice(-300)));
    delete pays[order.id];
    writeValue(PAYS_KEY, JSON.stringify(pays));
    bump((n) => n + 1);
  }

  const dayStart = startOfBusinessDay();
  const history = readHistory()
    .filter((item) => item.at >= dayStart)
    .sort((a, b) => a.at - b.at);
  const historyCash = history.reduce((sum, item) => sum + item.cash, 0);

  return (
    <div className="deliv">
      <h2>Deliveries</h2>
      {couriers.length === 0 && <p className="empty">No hay repartidores cargados.</p>}
      <div className="deliv-grid">
        {couriers.map((courier) => {
          const trip = tripOf(courier.id, orders);
          const pays = readPays();
          const onTheRoad = trip.some((order) => order.status === "en_camino");

          return (
            <section key={courier.id} className="deliv-card">
              <div className="row between">
                <h3>🛵 {courier.name}</h3>
                <span className={onTheRoad ? "deliv-pill road" : "deliv-pill home"}>{onTheRoad ? "En la calle" : "En el local"}</span>
              </div>

              {trip.length === 0 ? (
                <p className="hint">Sin pedidos. Mandale uno desde Pedidos (Delivery → Mandar con {courier.name}).</p>
              ) : (
                <ul className="deliv-list">
                  {trip.map((order) => {
                    const bill = pays[order.id];
                    const calc = payOf(order, bill);
                    const cash = order.payment === "efectivo";
                    return (
                      <li key={order.id} className="deliv-order">
                        <div className="deliv-order-top">
                          <span className="deliv-name">
                            <b>#{order.number}</b> {order.clientName || order.address || "Delivery"}{" "}
                            {order.status === "entregado" && <span className="deliv-done">entregado ✓</span>}
                          </span>
                          <span className="deliv-amount">
                            {money(localTotal(order))}
                            <small className={cash ? "deliv-tag cash" : "deliv-tag other"}>{PAYMENT_LABEL[order.payment]}</small>
                          </span>
                        </div>

                        {cash ? (
                          <>
                            <label className="deliv-change">
                              <span>Paga con</span>
                              <input inputMode="numeric" placeholder={"$ " + localTotal(order)} value={bill ? String(bill) : ""} onChange={(event) => setBill(order.id, event.target.value)} />
                            </label>
                            {calc.tooLow && <p className="deliv-warn">Ese billete no alcanza para el pedido ({money(calc.price)}).</p>}
                            <div className="deliv-calc">
                              <span>
                                Vuelto que se le da <b>{money(calc.vuelto)}</b>
                              </span>
                              <span className="deliv-bring">
                                Tiene que traer <strong>{money(calc.bring)}</strong>
                              </span>
                            </div>
                          </>
                        ) : (
                          <p className="hint">Pagó con {PAYMENT_LABEL[order.payment]}: no trae plata.</p>
                        )}

                        <button type="button" className="btn primary" onClick={() => void finishOrder(courier.id, courier.name, order)}>
                          Volvió ✓
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <h3 className="deliv-history-title">Historial de hoy</h3>
      {history.length === 0 ? (
        <p className="hint">Todavía no volvió ningún pedido hoy. Cada pedido que cierres con "Volvió ✓" queda anotado acá.</p>
      ) : (
        <div className="deliv-history">
          {history.map((item, index) => {
            const open = openHistoryId === item.id;
            const pesos = item.change + item.cash;
            return (
              <div key={item.id} className={open ? "deliv-trip open" : "deliv-trip"}>
                <button type="button" className="deliv-trip-head" onClick={() => setOpenHistoryId(open ? null : item.id)}>
                  <b>Entrega {index + 1}</b>
                  <span className="deliv-trip-who">🛵 {item.courierName}</span>
                  <span className="deliv-trip-time">volvió {timeOf(new Date(item.at).toISOString())}</span>
                  <span className="deliv-trip-count">
                    {item.orders.length} pedido{item.orders.length === 1 ? "" : "s"}
                  </span>
                  <strong className="deliv-trip-money">{money(pesos)}</strong>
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
                              <b>#{line.number}</b> {line.name}{" "}
                              {live?.status === "rechazado" && <span className="deliv-cancelled">anulado después</span>}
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
                      Trajo {money(pesos)}: {money(item.change)} de vuelto + {money(item.cash)} en efectivo.
                    </p>
                  </div>
                )}
              </div>
            );
          })}
          <div className="deliv-history-total">
            <span>
              {history.length} entrega{history.length === 1 ? "" : "s"} hoy · cobrado en efectivo
            </span>
            <strong>{money(historyCash)}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

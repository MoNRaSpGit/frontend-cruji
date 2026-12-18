import { useState } from "react";
import { DELIVERY_ENABLED, PRINTING_ENABLED, SIMPLE_MODE } from "../cruji.features";
import { useCourierDuty } from "../cruji.duty";
import { deliveryClosingsSince, tripOf } from "./DeliveriesScreen";
import { ProfitStat } from "../components/ProfitStat";
import { LineText } from "../components/LineText";
import { PrintModal } from "../components/PrintModal";
import { EditOrderModal } from "../components/EditOrderModal";
import { addRegisterExpense, assignCourier, cancelOrder, closeRegister, deleteRegisterExpense, markDelivered, markSent, setOpeningAmount, setOrderKind, useCruji } from "../cruji.store";
import { isSameDay, money, timeOf } from "../cruji.format";
import { isSpecialLine, localTotal } from "../cruji.menu";
import { printRegisterClosing, readLastRegisterClosing, saveLastRegisterClosing, type RegisterClosing } from "../cruji.print";
import { showNotice } from "../../../shared/state/dialog";
import type { Order, Status } from "../cruji.types";


const CHANNEL_LABEL = { mesa: "Mesa", mostrador: "Mostrador", whatsapp: "WhatsApp", web: "Web" } as const;
const STATUS_LABEL: Record<Status, string> = {
  por_aceptar: "Por aceptar",
  aceptado: "En preparación",
  en_camino: "En camino",
  entregado: "Entregado",
  rechazado: "Rechazado"
};
// Modo simple (17/12/2026): "En camino" se llama "Enviado" y el estado se avanza tocandolo.
const statusText = (status: Status) => (SIMPLE_MODE && status === "en_camino" ? "Enviado" : STATUS_LABEL[status]);
const PAYMENT_LABEL = { efectivo: "Efectivo", tarjeta: "POS", cuenta: "Cuenta corriente", transferencia: "Transferencia" } as const;

// Panel de control: arriba lo que entra y la ganancia; abajo los movimientos
// (pedido 1, 2, 3…) comprimidos. Al tocar uno se abre todo el detalle.
export function PedidosScreen() {
  const { orders, couriers, register } = useCruji();
  // Delivery (18/12/2026): al mandar un pedido solo se ofrecen los repartidores activos hoy (pestaña Deliveries).
  const duty = useCourierDuty();
  const activeCouriers = couriers.filter((item) => duty.isActive(item.id));
  const [openId, setOpenId] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Order | null>(null);
  const [editing, setEditing] = useState<Order | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [editingOpening, setEditingOpening] = useState(false);
  const [openingDraft, setOpeningDraft] = useState("");
  const [showExpenses, setShowExpenses] = useState(false);
  const [expenseDesc, setExpenseDesc] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [showClose, setShowClose] = useState(false);
  const [closing, setClosing] = useState(false);

  // Caja (19/11/2026): Pedidos muestra el turno de caja abierto (desde que se
  // abrio: a las 3 am o despues del ultimo cierre manual).
  const opening = register?.openingAmount ?? 0;
  const expenses = register?.expenses ?? [];
  const expensesTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const inShift = (iso: string) => (register ? iso >= register.openedAt : isSameDay(iso));

  function startOpening() {
    setOpeningDraft(opening ? String(opening) : "");
    setEditingOpening(true);
  }
  function saveOpening() {
    setEditingOpening(false);
    const value = Number(openingDraft || 0);
    if (Number.isFinite(value) && value >= 0 && value !== opening) setOpeningAmount(value);
  }
  function saveExpense() {
    const amount = Number(expenseAmount);
    if (!expenseDesc.trim() || !amount) return;
    addRegisterExpense(expenseDesc.trim(), amount);
    setExpenseDesc("");
    setExpenseAmount("");
  }

  // Lo mas nuevo arriba; los pedidos viejos van quedando abajo.
  const today = orders
    .filter((order) => inShift(order.createdAt) && order.status !== "rechazado" && order.status !== "por_aceptar")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number);
  const income = today.reduce((sum, order) => sum + localTotal(order), 0);
  // 19/11/2026: ganancia REAL = venta - costo de cada producto vendido (el
  // costo se guarda en el pedido al ingresarlo). Ya no es un porcentaje fijo.
  const profit = today.reduce((sum, order) => sum + (localTotal(order) - (order.cost ?? 0)), 0);
  const cashSales = today.filter((order) => order.payment === "efectivo").reduce((sum, order) => sum + localTotal(order), 0);
  const cardSales = today.filter((order) => order.payment === "tarjeta").reduce((sum, order) => sum + localTotal(order), 0);
  const transferSales = today.filter((order) => order.payment === "transferencia").reduce((sum, order) => sum + localTotal(order), 0);
  // Cierre de caja (18/12/2026): cuantos pedidos hubo por forma de pago y lo de cada delivery.
  const countOf = (payment: Order["payment"]) => today.filter((order) => order.payment === payment).length;
  const accountSales = today.filter((order) => order.payment === "cuenta").reduce((sum, order) => sum + localTotal(order), 0);
  // Cierre general (18/12/2026, pedido explicito): primero se finaliza a cada delivery; recien ahi se
  // cierra la caja. Caja final = caja inicial del local + cajas iniciales de los delivery (las devolvieron
  // al finalizar) + ventas en efectivo - gastos.
  const shiftStartMs = register ? new Date(register.openedAt).getTime() : 0;
  const closings = deliveryClosingsSince(shiftStartMs);
  const deliveryInitialTotal = closings.reduce((sum, item) => sum + item.change, 0);
  const finalCash = opening + deliveryInitialTotal + cashSales - expensesTotal;
  const pendingCouriers = couriers.filter((courier) => tripOf(courier.id, orders).length > 0 || (duty.isActive(courier.id) && duty.changeOf(courier.id) > 0));
  const counterOrders = today.filter((order) => order.courierId === null);
  const counterCash = counterOrders.filter((order) => order.payment === "efectivo").reduce((sum, order) => sum + localTotal(order), 0);

  // Ticket del cierre de caja (18/12/2026): se arma con lo que hay ANTES de cerrar (despues Pedidos arranca
  // de cero) y se guarda en este equipo para poder reimprimirlo.
  function buildRegisterClosing(): RegisterClosing {
    const chronological = [...today].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
    const payments = (["efectivo", "tarjeta", "transferencia", "cuenta"] as const).map((payment) => {
      const list = chronological.filter((order) => order.payment === payment);
      return {
        label: PAYMENT_LABEL[payment],
        amount: list.reduce((sum, order) => sum + localTotal(order), 0),
        orders: list.map((order) => ({ number: order.number, name: order.clientName || order.address || "Mostrador", total: localTotal(order) }))
      };
    });
    const productMap = new Map<string, { name: string; qty: number; amount: number }>();
    for (const order of chronological) {
      for (const line of order.lines) {
        if (isSpecialLine(line)) continue;
        const name = line.baseName ?? line.name;
        const entry = productMap.get(name) ?? { name, qty: 0, amount: 0 };
        entry.qty += line.qty;
        entry.amount += line.price * line.qty;
        productMap.set(name, entry);
      }
    }
    return {
      at: Date.now(),
      openedAt: register?.openedAt ?? new Date().toISOString(),
      opening,
      deliveryInitials: closings.map((item) => ({ name: item.courierName, amount: item.change })),
      payments,
      expenses: expenses.map((expense) => ({ description: expense.description, amount: expense.amount })),
      expensesTotal,
      cashSales,
      finalCash,
      totalSold: income,
      ordersCount: today.length,
      products: [...productMap.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name)),
      deliveries: closings.map((item) => ({ name: item.courierName, initial: item.change, orders: item.orders.map((order) => order.number), cash: item.cash })),
      counter: { count: counterOrders.length, cash: counterCash }
    };
  }

  function printClosing(closing: RegisterClosing) {
    printRegisterClosing(closing).catch((error) =>
      void showNotice((error instanceof Error ? error.message : "No se pudo imprimir el cierre.") + " Podés reimprimirlo con \"Reimprimir último cierre\".")
    );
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
        {/* Caja (19/11/2026): caja inicial y gastos del turno. */}
        <button type="button" className="stat stat-button" onClick={startOpening}>
          <span>Caja inicial ✎</span>
          {editingOpening ? (
            <input
              className="stat-input"
              autoFocus
              inputMode="numeric"
              value={openingDraft}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => setOpeningDraft(event.target.value.replace(/[^\d]/g, ""))}
              onBlur={saveOpening}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveOpening();
                if (event.key === "Escape") setEditingOpening(false);
              }}
            />
          ) : (
            <b>{money(opening)}</b>
          )}
          <small>con la que se abre la caja</small>
        </button>
        <button type="button" className="stat stat-button" onClick={() => setShowExpenses((value) => !value)}>
          <span>Gastos {showExpenses ? "▴" : "▾"}</span>
          <b className="debt">{money(expensesTotal)}</b>
          <small>{expenses.length} gastos · tocá para ver</small>
        </button>
      </div>

      {showExpenses && (
        <div className="card expenses">
          {expenses.length === 0 && <p className="hint">Sin gastos en este turno.</p>}
          {expenses.map((expense) => (
            <div key={expense.id} className="row between">
              <span>
                {expense.description} <small className="hint">{timeOf(expense.createdAt)}</small>
              </span>
              <span className="row">
                <b>{money(expense.amount)}</b>
                <button type="button" className="btn small" onClick={() => deleteRegisterExpense(expense.id)} aria-label="Borrar gasto">
                  ✕
                </button>
              </span>
            </div>
          ))}
          <div className="extra-cost">
            <input placeholder="En qué (ej: hielo)" autoComplete="off" value={expenseDesc} onChange={(event) => setExpenseDesc(event.target.value)} />
            <input placeholder="Monto" inputMode="numeric" autoComplete="off" value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value.replace(/[^\d]/g, ""))} />
            <div className="row">
              <button type="button" className="btn primary small" onClick={saveExpense} disabled={!expenseDesc.trim() || !Number(expenseAmount)}>
                + Agregar gasto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 20/11/2026: cuanto entro por cada forma de pago, en 3 tarjetitas. */}
      <div className="pay-cards">
        <div className="pay-card">
          <span>💵 Efectivo</span>
          <b>{money(cashSales)}</b>
        </div>
        <div className="pay-card">
          <span>💳 POS</span>
          <b>{money(cardSales)}</b>
        </div>
        <div className="pay-card">
          <span>🏦 Transferencia</span>
          <b>{money(transferSales)}</b>
        </div>
      </div>

      <button type="button" className="btn wide close-register" onClick={() => setShowClose(true)}>
        🔒 Cierre de caja
      </button>
      <p className="hint">Si no se cierra a mano, la caja se cierra sola a las 5 de la mañana.</p>
      {PRINTING_ENABLED && readLastRegisterClosing() && (
        <button
          type="button"
          className="link-danger reprint-closing"
          onClick={() => {
            const last = readLastRegisterClosing();
            if (last) printClosing(last);
          }}
        >
          🖨 Reimprimir último cierre
        </button>
      )}

      {showClose && (
        <div className="modal-backdrop" onClick={() => setShowClose(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Cierre de caja</h2>
            {pendingCouriers.length > 0 && (
              <div className="print-error">
                <b>Primero finalizá a los delivery.</b>
                <span>
                  Falta finalizar a {pendingCouriers.map((courier) => courier.name).join(", ")}. Andá a Deliveries y tocá Finalizar en cada uno; después cerrás la caja.
                </span>
              </div>
            )}
            <div className="close-summary">
              <div className="row between"><span>Caja inicial del local</span><b>{money(opening)}</b></div>
              <div className="row between">
                <span>
                  Cajas iniciales de los delivery
                  {closings.length > 0 && <small className="hint"> ({closings.map((item) => item.courierName + " " + money(item.change)).join(" · ")})</small>}
                </span>
                <b>{money(deliveryInitialTotal)}</b>
              </div>
              <div className="row between"><span>Ventas en efectivo ({countOf("efectivo")} {countOf("efectivo") === 1 ? "pedido" : "pedidos"})</span><b>{money(cashSales)}</b></div>
              <div className="row between"><span>Gastos</span><b className="debt">− {money(expensesTotal)}</b></div>
              <div className="row between total-line"><span>Caja final (efectivo que tiene que haber)</span><b>{money(finalCash)}</b></div>
              <div className="row between"><span>POS ({countOf("tarjeta")} {countOf("tarjeta") === 1 ? "pedido" : "pedidos"})</span><b>{money(cardSales)}</b></div>
              <div className="row between"><span>Transferencia ({countOf("transferencia")} {countOf("transferencia") === 1 ? "pedido" : "pedidos"})</span><b>{money(transferSales)}</b></div>
              {countOf("cuenta") > 0 && <div className="row between"><span>Cuenta corriente ({countOf("cuenta")} {countOf("cuenta") === 1 ? "pedido" : "pedidos"})</span><b>{money(accountSales)}</b></div>}
              <div className="row between"><span>Total vendido ({today.length} {today.length === 1 ? "pedido" : "pedidos"})</span><b>{money(income)}</b></div>
              <div className="row between"><span>Ganancia</span><b className="ok">{money(profit)}</b></div>
            </div>
            <div className="close-summary">
              <h3>Desglose</h3>
              {closings.length === 0 && <p className="hint">Ningún delivery finalizado en esta caja.</p>}
              {closings.map((item) => (
                <div key={item.id} className="row between">
                  <span>
                    🛵 {item.courierName}: caja inicial {money(item.change)} + {item.orders.length} {item.orders.length === 1 ? "pedido" : "pedidos"}
                    {item.orders.length > 0 && <small className="hint"> ({item.orders.map((order) => "#" + order.number).join(", ")})</small>}
                  </span>
                  <b>devolvió {money(item.change + item.cash)}</b>
                </div>
              ))}
              <div className="row between">
                <span>
                  🏪 Mostrador: {counterOrders.length} {counterOrders.length === 1 ? "pedido" : "pedidos"}
                </span>
                <b>{money(counterCash)} en efectivo</b>
              </div>
            </div>
            {PRINTING_ENABLED && <p className="hint">Al cerrar sale el ticket con todo el resumen.</p>}
            <p className="hint">Al cerrar, Pedidos arranca de cero (los pedidos quedan guardados en Mes).</p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn primary"
                disabled={closing || pendingCouriers.length > 0}
                onClick={async () => {
                  setClosing(true);
                  const summary = buildRegisterClosing();
                  const ok = await closeRegister();
                  setClosing(false);
                  if (!ok) return;
                  setShowClose(false);
                  saveLastRegisterClosing(summary);
                  if (PRINTING_ENABLED) printClosing(summary);
                }}
              >
                {closing ? "Cerrando…" : "Cerrar caja"}
              </button>
              <button type="button" className="btn" onClick={() => setShowClose(false)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <h3 className="moves-title">Movimientos</h3>
      <div className="moves">
        {today.length === 0 && <p className="empty">Todavía no hay pedidos hoy.</p>}
        {today.map((order) => {
          const open = openId === order.id;
          const courier = couriers.find((item) => item.id === order.courierId);
          return (
            <div key={order.id} className={open ? "move open" : "move"}>
              <button type="button" className="move-head" onClick={() => setOpenId(open ? null : order.id)}>
                <b className="move-num">Pedido #{order.number}</b>
                <span className="move-who">{order.table ? "Mesa " + order.table : order.clientName || CHANNEL_LABEL[order.channel]}</span>
                <span className="move-time">{timeOf(order.createdAt)}</span>
                {SIMPLE_MODE && (order.status === "aceptado" || order.status === "en_camino") && !(DELIVERY_ENABLED && order.kind === "delivery" && order.status === "aceptado") ? (
                  <span
                    role="button"
                    className={"status status-click " + order.status}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (order.status === "aceptado") markSent(order.id);
                      else markDelivered(order.id);
                    }}
                  >
                    {statusText(order.status)}
                  </span>
                ) : (
                  <span className={"status " + order.status}>{statusText(order.status)}</span>
                )}
                <b className="move-total">{money(order.total)}</b>
                <span className="move-arrow">{open ? "▴" : "▾"}</span>
              </button>

              {open && (
                <div className="move-body">
                  <p className="hint">
                    {CHANNEL_LABEL[order.channel]} · {order.kind === "delivery" ? "Delivery" : order.kind === "retiro" ? "Retira en local" : "Salón"} ·{" "}
                    {PAYMENT_LABEL[order.payment]}
                  </p>
                  {order.clientName && (
                    <p>
                      <b>{order.clientName}</b>
                      {order.phone ? " · " + order.phone : ""}
                    </p>
                  )}
                  {order.address && <p className="address">📍 {order.address}</p>}
                  <ul className="order-lines">
                    {order.lines.map((line) => (
                      <li key={line.name + (line.note ?? "")}>
                        <b>{line.qty} ×</b> <LineText line={line} /> <span className="hint">({money(line.price * line.qty)})</span>
                        {line.note ? <div className="cart-note">📝 {line.note}</div> : null}
                      </li>
                    ))}
                  </ul>
                  {order.note && <p className="note">📝 {order.note}</p>}

                  {/* Modo simple: sin delivery ni repartidores; el estado se cambia tocando la etiqueta de arriba. */}
                  {(!SIMPLE_MODE || DELIVERY_ENABLED) && (
                    <>
                  {/* 19/11/2026: elegir mostrador o delivery mientras se prepara. */}
                  {order.status === "aceptado" && order.kind !== "salon" && (
                    // Un solo botoncito: por defecto es mostrador; tocarlo lo pasa a delivery (y otra vez lo vuelve).
                    <button
                      type="button"
                      className={order.kind === "delivery" ? "kind-toggle on" : "kind-toggle"}
                      onClick={() => setOrderKind(order.id, order.kind === "delivery" ? "retiro" : "delivery")}
                    >
                      🛵 Delivery{order.kind === "delivery" ? " ✓" : ""}
                    </button>
                  )}
                  {order.status === "aceptado" && order.kind === "delivery" && (
                    <div className="couriers">
                      <span className="hint">Mandar con:</span>
                      <div className="row wrap">
                        {activeCouriers.map((item) => (
                          <button key={item.id} type="button" className="btn courier" onClick={() => assignCourier(order.id, item.id)}>
                            🛵 {item.name}
                          </button>
                        ))}
                        {activeCouriers.length === 0 && <span className="hint">No hay deliveries activos. Activalos en la pestaña Deliveries.</span>}
                      </div>
                    </div>
                  )}
                  {order.status === "aceptado" && order.kind !== "delivery" && (
                    <button type="button" className="btn primary" onClick={() => markDelivered(order.id)}>
                      {order.kind === "salon" ? "Cobrar y cerrar mesa" : "Entregado al cliente"}
                    </button>
                  )}
                  {order.status === "en_camino" && (
                    <div className="row between">
                      <span className="route">🛵 En camino con {courier?.name}</span>
                      <button type="button" className="btn primary small" onClick={() => markDelivered(order.id)}>
                        Marcar entregado
                      </button>
                    </div>
                  )}
                    </>
                  )}
                  {order.status === "entregado" && courier && <p className="hint">Entregado por {courier.name}</p>}

                  <div className="row between">
                    <b>Total {money(order.total)}</b>
                    <span className="row">
                      <button type="button" className="btn small" onClick={() => setEditing(order)}>
                        ✎ Editar
                      </button>
                      {PRINTING_ENABLED && (
                        <button type="button" className="btn small" onClick={() => setTicket(order)}>
                          🖨 Reimprimir
                        </button>
                      )}
                    </span>
                  </div>
                  {/* Anular (20/11/2026): el pedido deja de sumar en caja y en Mes. */}
                  {confirmCancel === order.id ? (
                    <div className="row between">
                      <span className="hint">¿Anular el pedido #{order.number}?</span>
                      <span className="row">
                        <button type="button" className="btn small danger" onClick={() => { cancelOrder(order.id); setConfirmCancel(null); setOpenId(null); }}>
                          Sí, anular
                        </button>
                        <button type="button" className="btn small" onClick={() => setConfirmCancel(null)}>
                          No
                        </button>
                      </span>
                    </div>
                  ) : (
                    <button type="button" className="link-danger" onClick={() => setConfirmCancel(order.id)}>
                      Anular pedido
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {ticket && <PrintModal order={ticket} autoPrint={false} onClose={() => setTicket(null)} />}
      {editing && <EditOrderModal order={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

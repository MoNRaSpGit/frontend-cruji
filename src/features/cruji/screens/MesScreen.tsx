import { useState } from "react";
import { LineText } from "../components/LineText";
import { SalesLineChart } from "../components/SalesLineChart";
import { useCruji } from "../cruji.store";
import { businessDate, money, timeOf } from "../cruji.format";
import { DISCOUNT_PRODUCT_ID, isSpecialLine, localTotal, SURCHARGE_PRODUCT_ID } from "../cruji.menu";
import type { Courier, Order, Payment } from "../cruji.types";

// Igual que el "Mes" de Joker: selector de mes, total y ganancia, semanas
// desplegables con sus dias y, abajo, el grafico historico por mes.
const MONTH_NAMES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MONTH_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

// Total por dia: todos los pedidos menos anulados (02/12/2026; antes solo entregados). 18/11/2026: se sacaron los
// meses de ejemplo). La app trae los pedidos desde el 1ro del mes pasado.
function dayTotals(year: number, month: number, orders: Order[], now: Date, field: "total" | "profit" = "total"): number[] {
  const days = new Date(year, month + 1, 0).getDate();
  const totals = Array(days).fill(0) as number[];
  void now;
  for (const order of orders) {
    const created = businessDate(order.createdAt);
    if (isSale(order) && created.getFullYear() === year && created.getMonth() === month)
      // 19/11/2026: ganancia real = venta - costo de los productos (no un %).
      totals[created.getDate() - 1] += field === "total" ? localTotal(order) : localTotal(order) - (order.cost ?? 0);
  }
  return totals;
}

// Meses de EJEMPLO (18/12/2026, pedido explicito): para mostrar como funciona Mes. Octubre y noviembre
// de 2026 salen con valores inventados SOLO si ese mes no tiene pedidos reales. Cuando haya pedidos
// de verdad en esos meses, se usan los reales y esto no se ve. Los valores son fijos (no cambian
// al recargar): mas movimiento viernes a domingo, menos a principio de semana.
const DEMO_MONTHS = new Set(["2026-9", "2026-10"]);
const DEMO_WEEKDAY_FACTOR = [1.25, 0.6, 0.7, 0.8, 0.95, 1.35, 1.5]; // domingo a sabado
const DEMO_PROFIT_RATIO = 0.38;

function demoDayTotals(year: number, month: number, field: "total" | "profit"): number[] {
  const days = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: days }, (_, index) => {
    const day = index + 1;
    const noise = 0.85 + (((day * 37 + month * 11) % 17) / 17) * 0.3;
    const total = Math.round((6800 * DEMO_WEEKDAY_FACTOR[new Date(year, month, day).getDay()] * noise) / 10) * 10;
    return field === "total" ? total : Math.round(total * DEMO_PROFIT_RATIO);
  });
}

// Totales por dia del mes: los reales; si no hay ninguno y el mes es de ejemplo, los de ejemplo.
function monthValues(year: number, month: number, orders: Order[], now: Date, field: "total" | "profit" = "total") {
  const real = dayTotals(year, month, orders, now, field);
  if (real.every((value) => value === 0) && DEMO_MONTHS.has(year + "-" + month)) return { values: demoDayTotals(year, month, field), demo: true };
  return { values: real, demo: false };
}

// 02/12/2026 (pedido de la duena): venta = todo pedido ingresado que no este
// anulado (igual que la caja), este entregado, en camino o en preparacion.
function isSale(order: Order) {
  return order.status !== "rechazado" && order.status !== "por_aceptar";
}
const STATUS_TEXT: Record<string, string> = { aceptado: "En preparación", en_camino: "En camino", entregado: "Entregado" };

const PAYMENT_LABELS: Record<Payment, string> = { efectivo: "Efectivo", tarjeta: "POS", transferencia: "Transferencia", cuenta: "Cuenta corriente" };

// Pedidos de un dia (01/12/2026): uno por uno, para ver quien pidio, que llevo,
// como pago y quien lo llevo. Mismos pedidos que cuentan en el total del dia
// (todos menos anulados, 02/12/2026), del primero al ultimo, con su estado.
function dayOrders(year: number, month: number, day: number, orders: Order[]) {
  return orders
    .filter((order) => {
      const created = businessDate(order.createdAt);
      return isSale(order) && created.getFullYear() === year && created.getMonth() === month && created.getDate() === day;
    })
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
}

function surchargeOf(order: Order) {
  return order.lines.filter((line) => line.productId === SURCHARGE_PRODUCT_ID).reduce((sum, line) => sum + line.price * line.qty, 0);
}

function discountOf(order: Order) {
  return -order.lines.filter((line) => line.productId === DISCOUNT_PRODUCT_ID).reduce((sum, line) => sum + line.price * line.qty, 0);
}

function kindLabel(order: Order, couriers: Courier[]) {
  if (order.kind === "delivery") {
    const courier = couriers.find((item) => item.id === order.courierId);
    return "Delivery" + (courier ? " · " + courier.name : "");
  }
  return order.kind === "retiro" ? "Retira en el local" : "Salón" + (order.table ? " · mesa " + order.table : "");
}

export function MesScreen() {
  const { orders, couriers } = useCruji();
  const [openDay, setOpenDay] = useState<string | null>(null);
  const now = businessDate(); // dia comercial (corte 3 am)
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [openWeeks, setOpenWeeks] = useState<Set<number>>(new Set([1]));

  const { values: totals, demo: isDemo } = monthValues(year, month, orders, now);
  const profits = monthValues(year, month, orders, now, "profit").values;
  const monthTotal = totals.reduce((sum, value) => sum + value, 0);
  const monthProfit = profits.reduce((sum, value) => sum + value, 0);

  // Semana 1 = dias 1-7, 2 = 8-14, 3 = 15-21, 4 = 22 en adelante (como en Joker).
  const weeks = [1, 2, 3, 4].map((number) => {
    const days = totals
      .map((total, index) => ({ day: index + 1, total, profit: profits[index] }))
      .filter((item) => Math.min(4, Math.ceil(item.day / 7)) === number)
      .map((item) => ({
        ...item,
        weekday: WEEKDAYS[new Date(year, month, item.day).getDay()],
        date: String(item.day).padStart(2, "0") + "/" + String(month + 1).padStart(2, "0") + "/" + year
      }));
    return { number, days, total: days.reduce((sum, item) => sum + item.total, 0), profit: days.reduce((sum, item) => sum + item.profit, 0) };
  });

  const history = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    const total = monthValues(date.getFullYear(), date.getMonth(), orders, now).values.reduce((sum, value) => sum + value, 0);
    return { key: date.getFullYear() + "-" + date.getMonth(), label: MONTH_SHORT[date.getMonth()], total, highlight: index === 5 };
  });

  function toggleWeek(number: number) {
    setOpenWeeks((current) => {
      const next = new Set(current);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  }

  function shiftMonth(delta: number) {
    const date = new Date(year, month + delta, 1);
    setYear(date.getFullYear());
    setMonth(date.getMonth());
    setOpenWeeks(new Set([1]));
  }

  return (
    <section>
      <div className="mes-head">
        <p className="hint">Mes</p>
        <div className="mes-selector">
          <button type="button" className="btn small" onClick={() => shiftMonth(-1)} aria-label="Mes anterior">
            ‹
          </button>
          <h2>
            {MONTH_NAMES[month]} {year}
          </h2>
          <button type="button" className="btn small" onClick={() => shiftMonth(1)} aria-label="Mes siguiente">
            ›
          </button>
        </div>
      </div>

      {isDemo && <p className="hint mes-demo">Datos de ejemplo, para mostrar cómo funciona. Se reemplazan solos cuando haya pedidos de ese mes.</p>}

      <div className="panel-top">
        <div className="stat hero">
          <span>Total del mes</span>
          <b>{money(monthTotal)}</b>
        </div>
        <div className="stat">
          <span>Ganancia</span>
          <b className="ok">{money(monthProfit)}</b>
        </div>
      </div>

      {weeks.map((week) => {
        const open = openWeeks.has(week.number);
        return (
          <div key={week.number} className="mes-week">
            <button type="button" className="mes-week-head" onClick={() => toggleWeek(week.number)} aria-expanded={open}>
              <span className="mes-arrow">{open ? "▾" : "▸"}</span>
              <h3>Semana {week.number}</h3>
              <span className="mes-week-totals">
                <b>{money(week.total)}</b>
                <small className="ok">+{money(week.profit)}</small>
              </span>
            </button>
            {open && (
              <table className="mes-table">
                <thead>
                  <tr>
                    <th>Día</th>
                    <th>Fecha</th>
                    <th className="num">Total</th>
                    <th className="num">Ganancia</th>
                  </tr>
                </thead>
                <tbody>
                  {week.days.map((item) => {
                    const dayKey = year + "-" + month + "-" + item.day;
                    const dayOpen = openDay === dayKey;
                    const detail = dayOpen ? dayOrders(year, month, item.day, orders) : null;
                    return [
                      <tr
                        key={item.day}
                        className={(item.total === 0 ? "empty-row" : "day-row") + (dayOpen ? " day-open" : "")}
                        onClick={item.total === 0 || isDemo ? undefined : () => setOpenDay(dayOpen ? null : dayKey)}
                      >
                        <td>
                          {item.total === 0 || isDemo ? "" : dayOpen ? "▾ " : "▸ "}
                          {item.weekday}
                        </td>
                        <td>{item.date}</td>
                        <td className="num">{money(item.total)}</td>
                        <td className="num ok">{item.total > 0 ? money(item.profit) : "-"}</td>
                      </tr>,
                      detail && (
                        <tr key={item.day + "-detail"} className="day-detail">
                          <td colSpan={4}>
                            <p className="hint">
                              {detail.length} {detail.length === 1 ? "pedido" : "pedidos"}
                            </p>
                            {detail.map((order) => {
                              const shipping = order.total - localTotal(order);
                              return (
                                <div key={order.id} className="day-order">
                                  <div className="day-order-head">
                                    <b>
                                      #{order.number} · {timeOf(order.createdAt)}
                                    </b>
                                    <span>{order.clientName || "Sin nombre"}</span>
                                    <b>{money(localTotal(order))}</b>
                                  </div>
                                  <ul className="day-order-lines">
                                    {order.lines
                                      .filter((line) => !isSpecialLine(line))
                                      .map((line, index) => (
                                        <li key={index}>
                                          <b>{line.qty} ×</b> <LineText line={line} />
                                          {line.note ? <small> · {line.note}</small> : null}
                                        </li>
                                      ))}
                                  </ul>
                                  <p className="hint">
                                    {STATUS_TEXT[order.status] ?? order.status} · {PAYMENT_LABELS[order.payment] ?? order.payment}
                                    {discountOf(order) > 0 ? " · descuento " + money(discountOf(order)) : ""}
                                    {surchargeOf(order) > 0 ? " (recargo " + money(surchargeOf(order)) + ")" : ""} · {kindLabel(order, couriers)}
                                    {order.kind === "delivery" && order.address ? " · " + order.address : ""}
                                    {order.phone ? " · " + order.phone : ""}
                                    {shipping > 0 ? " · envío " + money(shipping) : ""}
                                  </p>
                                  {order.note ? <p className="hint">Nota: {order.note}</p> : null}
                                </div>
                              );
                            })}
                          </td>
                        </tr>
                      )
                    ];
                  })}
                </tbody>
              </table>
            )}
          </div>
        );
      })}

      <div className="card">
        <h3>Ventas por mes</h3>
        <SalesLineChart points={history} ariaLabel="Ventas por mes" />
      </div>
      <p className="hint">Ganancia según lo que gana cada producto vendido.</p>
    </section>
  );
}

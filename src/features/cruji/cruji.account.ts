import type { Order } from "./cruji.types";

// Cuenta corriente (18/12/2026, pedido explicito): cuando el cliente queda AL DIA, lo de antes ya no se
// muestra ("que se borre todo, que no quede nada ahi"). En pantalla y en el estado de cuenta solo van
// los movimientos desde la ultima vez que el saldo quedo en cero. En la base no se borra nada: el
// historial completo queda para nosotros (GET /cruji/clients/:id/orders + pagos).
export type AccountMove =
  | { kind: "pedido"; date: string; amount: number; order: Order }
  | { kind: "pago"; date: string; amount: number };

export function pendingMoves(clientId: number, orders: Order[], payments: { date: string; amount: number }[]): AccountMove[] {
  const all: AccountMove[] = [
    ...orders
      .filter((order) => order.clientId === clientId && order.payment === "cuenta" && order.status !== "rechazado")
      .map((order) => ({ kind: "pedido" as const, date: order.createdAt, amount: order.total, order })),
    ...payments.map((payment) => ({ kind: "pago" as const, date: payment.date, amount: payment.amount }))
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "pedido" ? -1 : 1));
  let balance = 0;
  let lastZero = -1;
  all.forEach((move, index) => {
    balance += move.kind === "pedido" ? move.amount : -move.amount;
    if (balance <= 0.005) {
      balance = 0;
      lastZero = index;
    }
  });
  return all.slice(lastZero + 1);
}

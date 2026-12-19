import type { Order } from "./cruji.types";

// Cuenta corriente (18/12/2026, pedido explicito): lo que el cliente YA PAGO no se muestra mas ("si pago,
// se elimina todo"). En pantalla y en los tickets solo va lo que debe ahora. En la base no se borra nada:
// el historial completo queda para nosotros (GET /cruji/clients/:id/orders + pagos).
//
// Como se calcula: los pagos se descuentan de los pedidos mas viejos primero. Un pedido que quedo
// cubierto entero desaparece. Si un pago cubrio solo una parte, se ve el pedido y un renglon con lo que
// ya pago de eso. NO depende del orden de las fechas (un pedido cargado con fecha de ayer despues de un
// pago no hace aparecer todo el historial viejo).
export type AccountMove =
  | { kind: "pedido"; date: string; amount: number; order: Order }
  | { kind: "pago"; date: string; amount: number };

export function pendingMoves(clientId: number, orders: Order[], payments: { date: string; amount: number }[]): AccountMove[] {
  const accountOrders = orders
    .filter((order) => order.clientId === clientId && order.payment === "cuenta" && order.status !== "rechazado")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
  let paid = Math.round(payments.reduce((sum, payment) => sum + payment.amount, 0) * 100);
  let partial = 0;
  const pending: AccountMove[] = [];
  for (const order of accountOrders) {
    const amount = Math.round(order.total * 100);
    if (paid >= amount) {
      paid -= amount; // pagado entero: no se muestra
      continue;
    }
    if (paid > 0) {
      partial = paid; // pago parcial de este pedido
      paid = 0;
    }
    pending.push({ kind: "pedido", date: order.createdAt, amount: order.total, order });
  }
  if (partial > 0 && pending.length > 0) {
    const lastPayment = [...payments].sort((a, b) => b.date.localeCompare(a.date))[0];
    pending.push({ kind: "pago", date: lastPayment?.date ?? pending[0].date, amount: partial / 100 });
  }
  return pending;
}

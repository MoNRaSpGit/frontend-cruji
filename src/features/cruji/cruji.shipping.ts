import { SHIPPING_PRODUCT_ID } from "./cruji.menu";

// Costo de envio (22/12/2026): es SIEMPRE plata del repartidor. Estas funciones lo separan del pedido
// para mostrar en la liquidacion del delivery cuantos envios hizo, de cuanto y cuanto le corresponde.

// Lo que se cobro de envio en un pedido (renglon "Costo de envío"; 0 si no tiene).
export function shippingOf(order: { lines: { productId: string; price: number; qty: number }[] }): number {
  return order.lines.filter((line) => line.productId === SHIPPING_PRODUCT_ID).reduce((sum, line) => sum + line.price * line.qty, 0);
}

export type ShippingSummary = {
  count: number; // pedidos con envio
  amount: number; // total que le corresponde al delivery
  groups: { price: number; count: number }[]; // "3 x $30 + 2 x $60"
  notInHand: number; // parte de ese total que NO cobro en mano (pedidos pagados con POS, transferencia o cuenta)
};

export function summarizeShipping(items: { shipping: number; cash: boolean }[]): ShippingSummary {
  const byPrice = new Map<number, number>();
  let amount = 0;
  let notInHand = 0;
  let count = 0;
  for (const item of items) {
    if (item.shipping <= 0) continue;
    count += 1;
    amount += item.shipping;
    if (!item.cash) notInHand += item.shipping;
    byPrice.set(item.shipping, (byPrice.get(item.shipping) ?? 0) + 1);
  }
  const groups = [...byPrice.entries()].sort((a, b) => a[0] - b[0]).map(([price, n]) => ({ price, count: n }));
  return { count, amount, groups, notInHand };
}

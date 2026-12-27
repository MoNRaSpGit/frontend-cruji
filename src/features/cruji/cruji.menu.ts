import type { Product } from "./cruji.types";

export const MENU_CATEGORIES = ["Pizzas", "Hamburguesas", "Minutas", "Bebidas", "Postres"] as const;

export const MENU: Product[] = [
  { id: "pz-muza", category: "Pizzas", name: "Pizza muzzarella", price: 420, cost: 170, emoji: "🍕" },
  { id: "pz-esp", category: "Pizzas", name: "Pizza especial", price: 560, cost: 230, emoji: "🍕" },
  { id: "pz-fuga", category: "Pizzas", name: "Fugazzeta", price: 520, cost: 200, emoji: "🍕" },
  { id: "pz-napo", category: "Pizzas", name: "Pizza napolitana", price: 540, cost: 215, emoji: "🍕" },
  { id: "hb-clas", category: "Hamburguesas", name: "Hamburguesa clásica", price: 390, cost: 150, emoji: "🍔" },
  { id: "hb-doble", category: "Hamburguesas", name: "Hamburguesa doble", price: 520, cost: 210, emoji: "🍔" },
  { id: "hb-bacon", category: "Hamburguesas", name: "Hamburguesa con bacon", price: 560, cost: 230, emoji: "🥓" },
  { id: "mi-mila", category: "Minutas", name: "Milanesa con papas", price: 480, cost: 190, emoji: "🥩" },
  { id: "mi-chivi", category: "Minutas", name: "Chivito al plato", price: 690, cost: 290, emoji: "🥪" },
  { id: "mi-papas", category: "Minutas", name: "Papas fritas", price: 220, cost: 70, emoji: "🍟" },
  { id: "bb-coca", category: "Bebidas", name: "Coca-Cola 500 ml", price: 120, cost: 55, emoji: "🥤" },
  { id: "bb-coca15", category: "Bebidas", name: "Coca-Cola 1,5 L", price: 210, cost: 100, emoji: "🥤" },
  { id: "bb-agua", category: "Bebidas", name: "Agua mineral", price: 90, cost: 35, emoji: "💧" },
  { id: "bb-cerv", category: "Bebidas", name: "Cerveza 1 L", price: 260, cost: 120, emoji: "🍺" },
  { id: "po-flan", category: "Postres", name: "Flan con dulce de leche", price: 180, cost: 60, emoji: "🍮" },
  { id: "po-helado", category: "Postres", name: "Helado 2 bochas", price: 200, cost: 70, emoji: "🍨" }
];

export function findMenuItem(id: string) {
  return MENU.find((item) => item.id === id);
}

// Agregados de pizza (20/11/2026, lista de la dueña). Precio segun tamaño:
// 1/2 metro $60 (costo $30), 1 metro $100 (costo $60).
const PIZZA_EXTRA_LABELS = [
  "Jamón", "Panceta", "Salame", "Choclo", "Aceituna", "Morrón", "Cebolla", "Huevo",
  "Albahaca", "Tomate", "Fritas", "Cheddar", "Ananá", "Cebolla caramelizada", "Bondiola", "Muzzarella extra"
];
export type PizzaExtra = { id: string; label: string; price: number; cost: number };
export function pizzaExtrasFor(product: { category: string; name: string }): PizzaExtra[] {
  if (product.category !== "Pizzas") return [];
  const big = /·\s*1M$/.test(product.name);
  return PIZZA_EXTRA_LABELS.map((label) => ({ id: label, label, price: big ? 100 : 60, cost: big ? 60 : 30 }));
}

// Salsas de los combos (11/12/2026): se marcan 0, 1 o más; sin costo.
export const COMBO_SAUCES = ["Salsa de ajo", "Salsa búfalo", "Salsa de mostaza"] as const;
// 17/12/2026: el producto ya trae su salsa (no se marca aca); TODA salsa que se marca es extra y suma $40. La web (frontend-cruji-menu) y el servidor usan la misma regla (19/12/2026).
export const INCLUDED_SAUCES = 0; // 17/12/2026: la salsa que ya trae el producto no se elige; cada salsa que se suma es extra
export const EXTRA_SAUCE_PRICE = 40;
export function extraSaucesCost(count: number): number {
  return Math.max(0, count - INCLUDED_SAUCES) * EXTRA_SAUCE_PRICE;
}
export function saucesFor(product: { category: string }): readonly string[] {
  return product.category === "Combos" ? COMBO_SAUCES : [];
}

// "Reforzado" (19/12/2026, pedido del cliente): opcion de cualquier producto que no sea bebida; suma un
// monto fijo. OJO: la web (frontend-cruji-menu) y el servidor (pedidos web) usan el mismo valor.
export const REINFORCED_PRICE = 100;
export const REINFORCED_LABEL = "Reforzado";
export function canReinforce(product: { category: string }): boolean {
  return product.category !== "Bebidas";
}

// "Con papas" (27/12/2026, pedido del cliente): opcion de los Sándwiches. Por defecto NO lleva papas;
// si las piden suma $60. El nombre del agregado es "Papas" para que el renglon diga "con papas".
// OJO: la web (frontend-cruji-menu) y el servidor (pedidos web) usan el mismo valor.
export const FRIES_PRICE = 60;
export const FRIES_LABEL = "Papas";
export function canFries(product: { category: string }): boolean {
  return product.category === "Sándwiches";
}

// Costo de envio (20/11/2026): opciones fijas. Va como renglon del pedido con
// este productId (no es un producto del menu: costo 0, no sale en la comanda).
export const SHIPPING_OPTIONS = [0, 25, 30, 40, 60] as const; // 19/12/2026: el de $50 pasa a $60
export const SHIPPING_PRODUCT_ID = "envio";

// Recargo por pagar con tarjeta (POS) (02/12/2026, pedido de la duena): debito +7%,
// credito +15%, sobre los productos (no sobre el envio). Va como renglon aparte.
export const SURCHARGE_PRODUCT_ID = "recargo";
// 04/12/2026: + "sin" (0%) por defecto; con 0% no hay renglon de recargo (precio 0 se descarta).
export type CardType = "sin" | "debito" | "credito";
export const CARD_SURCHARGE: Record<CardType, { pct: number; label: string }> = {
  sin: { pct: 0, label: "sin" },
  debito: { pct: 7, label: "débito" },
  credito: { pct: 15, label: "crédito" }
};
export function surchargeLine(productsSubtotal: number, card: CardType) {
  const { pct, label } = CARD_SURCHARGE[card];
  return { productId: SURCHARGE_PRODUCT_ID, name: "Recargo " + label + " " + pct + "%", price: Math.round((productsSubtotal * pct) / 100), qty: 1, extras: [], removed: [] };
}
export function surchargePct(name: string): number | null {
  const match = /^Recargo (?:débito|crédito) (\d+)%$/.exec(name);
  return match ? Number(match[1]) : null;
}

// Descuento (03/12/2026, pedido de la duena): % libre (5, 10, 20...) sobre los
// productos. Renglon aparte en negativo; el recargo de tarjeta se calcula
// despues, sobre lo ya descontado.
export const DISCOUNT_PRODUCT_ID = "descuento";
export function discountLine(productsSubtotal: number, pct: number) {
  return { productId: DISCOUNT_PRODUCT_ID, name: "Descuento " + pct + "%", price: -Math.round((productsSubtotal * pct) / 100), qty: 1, extras: [], removed: [] };
}
export function discountPct(name: string): number | null {
  const match = /^Descuento (\d+)%$/.exec(name);
  return match ? Number(match[1]) : null;
}
// Renglones que no son productos (no van en la comanda ni en "que se vendio").
export function isSpecialLine(line: { productId: string }) {
  return line.productId === SHIPPING_PRODUCT_ID || line.productId === SURCHARGE_PRODUCT_ID || line.productId === DISCOUNT_PRODUCT_ID;
}

// El servidor guarda el envio y el recargo sin producto (product_id NULL), asi que
// al volver llegan con productId "". Se reconocen por el nombre (02/12/2026; antes
// el envio se perdia al recargar y sumaba en caja/Mes y salia en la comanda).
export function normalizeSpecialLine<T extends { productId: string; name: string }>(line: T): T {
  if (line.productId) return line;
  if (line.name === "Costo de envío") return { ...line, productId: SHIPPING_PRODUCT_ID };
  if (surchargePct(line.name) !== null) return { ...line, productId: SURCHARGE_PRODUCT_ID };
  if (discountPct(line.name) !== null) return { ...line, productId: DISCOUNT_PRODUCT_ID };
  return line;
}

// Lo que es del local (20/11/2026): el total del pedido SIN el costo de envio,
// que es plata del repartidor. Se usa en caja, ganancia y Mes.
export function localTotal(order: { total: number; lines: { productId: string; price: number; qty: number }[] }): number {
  const shipping = order.lines.filter((line) => line.productId === SHIPPING_PRODUCT_ID).reduce((sum, line) => sum + line.price * line.qty, 0);
  return order.total - shipping;
}

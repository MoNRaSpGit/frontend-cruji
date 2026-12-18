export type Role = "mesas" | "caja";
export type Channel = "mesa" | "mostrador" | "whatsapp" | "web";
export type Kind = "salon" | "delivery" | "retiro";
export type Status = "por_aceptar" | "aceptado" | "en_camino" | "entregado" | "rechazado";
export type Payment = "efectivo" | "tarjeta" | "cuenta" | "transferencia"; // "tarjeta" se muestra como POS (20/11/2026)

// ingredients (18/11/2026): opcional; si no tiene, no se muestra nada.
export type Product = { id: string; category: string; name: string; price: number; cost: number; emoji: string; ingredients?: string[] };
// "name" ya incluye los extras elegidos (ej: "Pizza muzzarella + panceta") y "price" los suma.
// baseName = nombre del producto solo (para la comanda); removed = ingredientes
// que se destildaron al tomar el pedido ("SIN lechuga") (18/11/2026).
export type OrderLine = { productId: string; name: string; price: number; qty: number; extras?: string[]; baseName?: string; removed?: string[]; extraCost?: number; note?: string };

export type Order = {
  id: string;
  number: number;
  channel: Channel;
  kind: Kind;
  status: Status;
  table: number | null;
  lines: OrderLine[];
  note: string;
  clientName: string;
  phone: string;
  address: string;
  payment: Payment;
  clientId: number | null;
  courierId: number | null;
  total: number;
  cost: number;
  createdAt: string;
  deliveredAt: string | null;
};

export type Courier = { id: number; name: string };
export type AccountClient = { id: number; name: string; phone: string; address?: string; balance: number; payments: { date: string; amount: number }[] };

export type CrujiState = {
  orders: Order[];
  nextNumber?: number;
  clients: AccountClient[];
  couriers: Courier[];
  // Productos y categorias editables desde "Productos" (18/11/2026). Si todavia
  // no se edito nada, se usa el menu de ejemplo (cruji.menu.ts).
  products?: Product[];
  categories?: string[];
  // Caja (19/11/2026): turno abierto, con caja inicial y gastos.
  register?: Register | null;
  // Stock de bebidas (01/12/2026): cuantas quedan por producto (puede ser negativo).
  stock?: Record<string, number>;
  // Mes (18/12/2026): total y ganancia por dia comercial ("2026-11-03"), 6 meses, sumados en el servidor.
  // Los pedidos completos llegan solo desde el 1ro del mes pasado (para que la app sea liviana).
  dailyTotals?: Record<string, { total: number; profit: number }>;
};

export type RegisterExpense = { id: number; description: string; amount: number; createdAt: string };
export type Register = { id: number; openedAt: string; openingAmount: number; openingSet?: boolean; expenses: RegisterExpense[] };

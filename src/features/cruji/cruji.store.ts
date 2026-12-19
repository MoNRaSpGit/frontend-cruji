import { useEffect, useState, useSyncExternalStore } from "react";
import { API_BASE_URL } from "../../shared/config/api";
import { trackActivity } from "../../shared/state/activityLog";
import { showNotice } from "../../shared/state/dialog";
import { clearSession, getToken, saveSession, type SessionUser } from "../../shared/state/session";
import type { Channel, CrujiState, Kind, Order, OrderLine, Payment, Product } from "./cruji.types";
import { normalizeSpecialLine } from "./cruji.menu";

// CRUJI en produccion (18/11/2026): los datos viven en tablas del backend
// (pedidos, clientes, productos, repartidores). Cada accion llama a su endpoint
// y el servidor devuelve el estado fresco. Cada 2 s se consulta si cambio algo
// (otro dispositivo); si no cambio, el servidor responde "sin cambios".
export type SyncStatus = "conectando" | "en-linea" | "sin-conexion";

const EMPTY: CrujiState = { orders: [], clients: [], couriers: [], products: [], categories: [] };

let state: CrujiState = EMPTY;
let version = -1;
let syncStatus: SyncStatus = "conectando";
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function setStatus(next: SyncStatus) {
  if (syncStatus !== next) {
    syncStatus = next;
    emit();
  }
}

// orderId (09/12/2026): el numero de pedido se repite de una caja a otra, asi que el pedido recien
// creado se busca por su id; orderNumber queda como respaldo con un servidor viejo.
type ServerReply = { ok: boolean; version: number; unchanged?: boolean; state: CrujiState | null; orderNumber?: number; orderId?: string };

async function api(path: string, init?: RequestInit): Promise<ServerReply> {
  const token = getToken();
  const response = await fetch(API_BASE_URL + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }
  });
  // Sesion vencida o cerrada en otro lado: vuelve al login (20/11/2026).
  if (response.status === 401) {
    clearSession();
    throw new Error("Tu sesión se cerró. Volvé a ingresar.");
  }
  if (!response.ok) {
    let message = "No se pudo guardar. Revisá la conexión.";
    try {
      const data = (await response.json()) as { message?: string | string[] };
      if (data.message) message = Array.isArray(data.message) ? data.message[0] : data.message;
    } catch {
      // sin cuerpo
    }
    throw new Error(message);
  }
  return (await response.json()) as ServerReply;
}

function adopt(reply: ServerReply) {
  if (reply.state) {
    // Envio y recargo de tarjeta vuelven sin productId: se reconocen por el nombre.
    state = { ...reply.state, orders: reply.state.orders.map((order) => ({ ...order, lines: order.lines.map(normalizeSpecialLine) })) };
  }
  version = reply.version;
  setStatus("en-linea");
  emit();
}

async function poll() {
  if (!getToken()) return; // sin sesion no se consulta nada
  // Mientras se guarda algo, no se pisa la pantalla con una respuesta vieja (ver patchOrder).
  if (inflight > 0) return;
  try {
    const reply = await api(version >= 0 ? "/cruji/state?since=" + version : "/cruji/state");
    if (reply.unchanged) setStatus("en-linea");
    else adopt(reply);
  } catch {
    setStatus("sin-conexion");
  }
}

// Escritura: llama al endpoint; si falla, avisa y no cambia nada en pantalla.
let inflight = 0;

async function write(path: string, method: string, body?: unknown): Promise<ServerReply | null> {
  inflight += 1;
  try {
    const reply = await api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    adopt(reply);
    return reply;
  } catch (error) {
    // Cartel propio de CRUJI (no el de Windows/navegador).
    void showNotice(error instanceof Error ? error.message : "No se pudo guardar.");
    return null;
  } finally {
    inflight -= 1;
  }
}

if (typeof window !== "undefined") {
  void poll();
  window.setInterval(() => void poll(), 2000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void poll();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCruji(): CrujiState {
  return useSyncExternalStore(subscribe, () => state);
}

// Cambia cada vez que el servidor tiene algo nuevo (un pedido, un cambio de estado, de cualquier equipo).
export function useStoreVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

// ---------------- Datos que se piden aparte (18/12/2026, como Joker) ----------------
// El estado que se refresca cada 2 s es liviano (solo lo de hoy). Lo viejo se pide cuando una pestaña
// lo necesita: Mes (el mes elegido) y el detalle de un cliente de cuenta corriente.
const normalizeOrders = (list: Order[]): Order[] => list.map((order) => ({ ...order, lines: order.lines.map(normalizeSpecialLine) }));

export type MonthData = { orders: Order[]; dailyTotals: Record<string, { total: number; profit: number }> };

export async function fetchMonth(month: string): Promise<MonthData> {
  const reply = (await api("/cruji/month?month=" + encodeURIComponent(month))) as unknown as Partial<MonthData>;
  return { orders: normalizeOrders(reply.orders ?? []), dailyTotals: reply.dailyTotals ?? {} };
}

export async function fetchClientOrders(clientId: number): Promise<Order[]> {
  const reply = (await api("/cruji/clients/" + clientId + "/orders")) as unknown as { orders?: Order[] };
  return normalizeOrders(reply.orders ?? []);
}

// Pide un dato al servidor al abrir la pantalla (o al cambiar "key") y lo vuelve a pedir, sin tapar
// la pantalla, cuando hay algo nuevo en el servidor. key = null: no pide nada.
export function useServerData<T>(key: string | null, load: () => Promise<T>): { data: T | null; error: string } {
  const serverVersion = useStoreVersion();
  const [entry, setEntry] = useState<{ key: string; value: T } | null>(null);
  const [error, setError] = useState("");
  const sameKey = entry !== null && entry.key === key;
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timeoutId = window.setTimeout(
      () => {
        load()
          .then((value) => {
            if (cancelled) return;
            setEntry({ key, value });
            setError("");
          })
          .catch((loadError) => {
            if (!cancelled) setError(loadError instanceof Error ? loadError.message : "No se pudo cargar.");
          });
      },
      sameKey ? 400 : 0
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serverVersion]);
  return { data: sameKey ? entry.value : null, error };
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => syncStatus);
}

// ---------------- Pedidos ----------------
export type NewOrderInput = {
  channel: Channel;
  kind: Kind;
  table?: number | null;
  lines: OrderLine[];
  note?: string;
  clientName?: string;
  phone?: string;
  address?: string;
  payment?: Payment;
  clientId?: number | null;
};

// Devuelve el pedido ya GUARDADO en el servidor (o null si no se pudo guardar).
export async function createOrder(input: NewOrderInput): Promise<Order | null> {
  const reply = await write("/cruji/orders", "POST", input);
  if (!reply?.orderNumber) return null;
  const made =
    (reply.orderId ? state.orders.find((order) => order.id === reply.orderId) : undefined) ??
    // Respaldo: de varios con el mismo numero, el mas nuevo.
    state.orders.filter((order) => order.number === reply.orderNumber).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
    null;
  if (made) {
    trackActivity(
      "accion",
      made.channel === "mesa"
        ? "Pedido #" + made.number + " de la mesa " + made.table + " enviado a caja ($" + Math.round(made.total) + ")"
        : "Pedido #" + made.number + " ingresado en caja" + (made.clientName ? " (" + made.clientName + ")" : "") + " ($" + Math.round(made.total) + ")"
    );
  }
  return made;
}

type OrderPatch = { action: "accept" | "reject" | "courier" | "sent" | "delivered" | "kind" | "cancel"; courierId?: number; kind?: "retiro" | "delivery" };

// Lo que el servidor va a hacer con el pedido, aplicado ya en pantalla (ver patchOrder).
function applyPatch(order: Order, body: OrderPatch): Order {
  switch (body.action) {
    case "accept":
      return order.status === "por_aceptar" ? { ...order, status: "aceptado" } : order;
    case "reject":
    case "cancel":
      return { ...order, status: "rechazado" };
    case "kind":
      return body.kind ? { ...order, kind: body.kind, courierId: null } : order;
    case "courier":
      return { ...order, courierId: body.courierId ?? order.courierId, status: "en_camino" };
    case "sent":
      return { ...order, status: "en_camino" };
    case "delivered":
      return { ...order, status: "entregado", deliveredAt: new Date().toISOString() };
  }
}

// 18/12/2026 (pedido explicito: "cuando cambiamos los estados esta lento"): el cambio se ve AL
// INSTANTE en pantalla y se guarda en el servidor por detras. Si el servidor no lo acepta, avisa
// y la pantalla vuelve a lo que diga el servidor.
function patchOrder(id: string, body: OrderPatch) {
  state = { ...state, orders: state.orders.map((order) => (order.id === id ? applyPatch(order, body) : order)) };
  emit();
  void write("/cruji/orders/" + encodeURIComponent(id), "PATCH", body).then((reply) => {
    if (!reply) {
      version = -1;
      void poll();
    }
  });
}

export function acceptOrder(id: string) {
  trackActivity("accion", "Pedido aceptado en caja");
  patchOrder(id, { action: "accept" });
}

export function rejectOrder(id: string) {
  trackActivity("accion", "Pedido rechazado en caja");
  patchOrder(id, { action: "reject" });
}

export function assignCourier(id: string, courierId: number) {
  trackActivity("accion", "Repartidor asignado");
  patchOrder(id, { action: "courier", courierId });
}

// Cambiar el nombre de un repartidor (18/12/2026).
export function renameCourier(id: number, name: string) {
  trackActivity("accion", "Repartidor renombrado: " + name);
  return write("/cruji/couriers/" + id, "PUT", { name });
}

export function markSent(id: string) {
  trackActivity("accion", "Pedido marcado como enviado");
  patchOrder(id, { action: "sent" });
}

export function markDelivered(id: string) {
  trackActivity("accion", "Pedido marcado como entregado");
  patchOrder(id, { action: "delivered" });
}

// ---------------- Cuenta corriente ----------------
export function addClient(name: string, phone: string, address: string) {
  trackActivity("accion", "Cliente agregado a cuenta corriente: " + name);
  void write("/cruji/clients", "POST", { name, phone, address });
}

// Devuelve true solo si el servidor guardo el pago (recien ahi se imprime el comprobante).
export async function registerPayment(clientId: number, amount: number): Promise<boolean> {
  trackActivity("accion", "Pago registrado en cuenta corriente ($" + Math.round(amount) + ")");
  return (await write("/cruji/clients/" + clientId + "/payments", "POST", { amount })) !== null;
}

// ---------------- Productos y categorias ----------------
export function productsOf(current: CrujiState): Product[] {
  return current.products ?? [];
}

export function categoriesOf(current: CrujiState): string[] {
  return current.categories ?? [];
}

export type ProductInput = { id?: string; name: string; price: number; cost?: number; category: string; ingredients: string[] };

export function saveProduct(input: ProductInput) {
  const body = { name: input.name, price: input.price, cost: input.cost, category: input.category, ingredients: input.ingredients.map((item) => item.trim()).filter(Boolean) };
  void (input.id ? write("/cruji/products/" + encodeURIComponent(input.id), "PUT", body) : write("/cruji/products", "POST", body));
}

export function deleteProduct(id: string) {
  void write("/cruji/products/" + encodeURIComponent(id), "DELETE");
}

export function addCategory(name: string) {
  if (name.trim()) void write("/cruji/categories", "POST", { name: name.trim() });
}

// Stock de bebidas (01/12/2026): la clienta cuenta y fija cuantas hay.
export async function setStock(productId: string, qty: number): Promise<boolean> {
  trackActivity("accion", "Stock de bebida editado");
  return (await write("/cruji/stock/" + encodeURIComponent(productId), "PUT", { qty })) !== null;
}

// Pedidos (19/11/2026): pasar un pedido en preparacion a mostrador o delivery.
export function setOrderKind(id: string, kind: "retiro" | "delivery") {
  trackActivity("accion", kind === "delivery" ? "Pedido pasado a delivery" : "Pedido pasado a mostrador");
  patchOrder(id, { action: "kind", kind });
}

// ---------------- Caja (19/11/2026) ----------------
export function setOpeningAmount(amount: number) {
  trackActivity("accion", "Caja inicial: $" + Math.round(amount));
  void write("/cruji/register/opening", "PUT", { amount });
}

export function addRegisterExpense(description: string, amount: number) {
  trackActivity("accion", "Gasto de caja: " + description + " ($" + Math.round(amount) + ")");
  void write("/cruji/register/expenses", "POST", { description, amount });
}

export function deleteRegisterExpense(id: number) {
  trackActivity("accion", "Gasto de caja borrado");
  void write("/cruji/register/expenses/" + id, "DELETE");
}

export async function closeRegister(): Promise<boolean> {
  trackActivity("accion", "Cierre de caja");
  return (await write("/cruji/register/close", "POST")) !== null;
}

// Acceso rapido (20/11/2026): iniciar la caja desde Nuevo pedido y esperar la respuesta.
export async function startRegister(amount: number): Promise<boolean> {
  trackActivity("accion", "Caja iniciada desde Nuevo pedido: $" + Math.round(amount));
  return (await write("/cruji/register/opening", "PUT", { amount })) !== null;
}

// Editar / anular un pedido ya ingresado (20/11/2026).
export async function editOrder(id: string, lines: OrderLine[], change?: { payment: Payment; clientName?: string }): Promise<boolean> {
  trackActivity("accion", change ? "Pedido editado (medio de pago)" : "Pedido editado");
  return (await write("/cruji/orders/" + encodeURIComponent(id), "PUT", { lines, ...change })) !== null;
}

export function cancelOrder(id: string) {
  trackActivity("accion", "Pedido anulado");
  patchOrder(id, { action: "cancel" });
}

// Lectura del estado actual fuera de React (la usa la comanda para listar
// los ingredientes que SI van, 20/11/2026).
export function getCrujiState(): CrujiState {
  return state;
}

// ---------------- Login (20/11/2026) ----------------
// Ingresa y, aprovechando la pantalla de carga, trae todo el estado (pedidos,
// productos, caja) antes de mostrar la app.
export async function login(username: string, password: string): Promise<SessionUser> {
  const response = await fetch(API_BASE_URL + "/cruji/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: username.trim().toLowerCase(), password })
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Usuario o contraseña incorrectos.");
    throw new Error("No se pudo conectar. Revisá internet y probá de nuevo.");
  }
  const data = (await response.json()) as { token: string; user: SessionUser };
  saveSession(data.token, data.user);
  trackActivity("login", "Ingresó " + data.user.username);
  return data.user;
}

export async function loadInitialState(): Promise<void> {
  version = -1;
  await poll();
}

export async function logout() {
  const token = getToken();
  trackActivity("logout", "Salió");
  if (token) {
    try {
      await fetch(API_BASE_URL + "/cruji/auth/logout", { method: "POST", headers: { Authorization: "Bearer " + token } });
    } catch {
      // igual se cierra en este navegador
    }
  }
  clearSession();
  state = EMPTY;
  version = -1;
  emit();
}

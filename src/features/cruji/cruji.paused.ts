import { useSyncExternalStore } from "react";
import { getSessionUser } from "../../shared/state/session";
import { onRemoteApplied } from "./cruji.sync";
import type { OrderLine, Payment } from "./cruji.types";
import type { CardType } from "./cruji.menu";

// Pedidos en pausa (19/12/2026, pedido de la clienta): mientras arma un pedido y el cliente tarda en
// contestar (forma de pago, etc.), lo deja "en pausa", arma otro y despues lo retoma tal cual quedo.
// Se guardan en ESTE equipo (localStorage), uno por usuario; sobreviven a recargar la pagina. Nada de
// esto va al servidor hasta que se toca "Ingresar pedido".
export type PausedOrder = {
  id: string;
  at: number;
  clientName: string;
  phone: string;
  address: string;
  // Boton "Mostrador" (Cruji): retira en el local.
  counter: boolean;
  payment: Payment;
  card: CardType;
  note: string;
  lines: OrderLine[];
};

const MAX_PAUSED = 10;

function storageKey() {
  const user = getSessionUser();
  return "cruji-paused-orders-" + (user ? user.username : "anon");
}

function read(): PausedOrder[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey()) || "[]") as PausedOrder[];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string" && Array.isArray(item.lines)) : [];
  } catch {
    return [];
  }
}

let cache: PausedOrder[] = typeof window !== "undefined" ? read() : [];
let cacheKey = typeof window !== "undefined" ? storageKey() : "";
const listeners = new Set<() => void>();

onRemoteApplied("cruji-paused-orders-", () => {
  cache = read();
  listeners.forEach((listener) => listener());
});

function current(): PausedOrder[] {
  // Si cambio el usuario (otra sesion en el mismo equipo), se lee su lista.
  if (storageKey() !== cacheKey) {
    cacheKey = storageKey();
    cache = read();
  }
  return cache;
}

function save(next: PausedOrder[]) {
  cache = next;
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(next));
  } catch {
    // Sin storage: dura mientras la pagina siga abierta.
  }
  listeners.forEach((listener) => listener());
}

export function pauseOrder(draft: Omit<PausedOrder, "id" | "at">): boolean {
  const list = current();
  if (list.length >= MAX_PAUSED) return false;
  save([...list, { ...draft, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now() }]);
  return true;
}

// Saca el pedido de la lista y lo devuelve (para retomarlo).
export function takePausedOrder(id: string): PausedOrder | null {
  const list = current();
  const found = list.find((item) => item.id === id) ?? null;
  if (found) save(list.filter((item) => item.id !== id));
  return found;
}

export function discardPausedOrder(id: string) {
  save(current().filter((item) => item.id !== id));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePausedOrders(): PausedOrder[] {
  return useSyncExternalStore(subscribe, current);
}

// Retomar desde el aviso flotante (19/12/2026): el aviso vive fuera de Nuevo pedido; pide retomar y
// Nuevo pedido (al abrirse) carga ese pedido. Un solo pedido pendiente de retomar a la vez.
let resumeRequest: string | null = null;
const resumeListeners = new Set<() => void>();

export function requestResume(id: string) {
  resumeRequest = id;
  resumeListeners.forEach((listener) => listener());
}

export function clearResumeRequest() {
  resumeRequest = null;
  resumeListeners.forEach((listener) => listener());
}

export function useResumeRequest(): string | null {
  return useSyncExternalStore(
    (listener) => {
      resumeListeners.add(listener);
      return () => resumeListeners.delete(listener);
    },
    () => resumeRequest
  );
}

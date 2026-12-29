import { API_BASE_URL } from "../../shared/config/api";
import { getToken } from "../../shared/state/session";

// COPIA EN EL SERVIDOR de todo lo que la app guarda en el equipo (29/12/2026, pedido explicito del usuario:
// "ningun dato puede quedar en ellos y no en nosotros"). La app sigue escribiendo en el equipo (rapido, como
// siempre); este modulo se entera de cada cambio, lo sube en segundo plano (con reintentos si no hay conexion) y
// baja lo que cambio en otros equipos. Si falla algo, la app sigue funcionando igual que antes.
//
// - Datos "compartidos" (repartidores activos, caja inicial de cada delivery, historial de cierres, ultimo
//   cierre de caja, pedidos en pausa, plan): se suben y los demas equipos los reciben.
// - Datos "del equipo" (impresora elegida, copias, estilo): se suben con el id del equipo para que los veamos,
//   pero cada equipo conserva los suyos.
const SHARED_PREFIXES = ["cruji-delivery-duty", "cruji-delivery-settled-", "cruji-delivery-history", "cruji-last-register-closing", "cruji-paused-orders-", "cruji.plan"];
const DEVICE_KEYS = ["cruji.print.printer", "cruji.print.copies", "cruji.print.mode", "cruji.theme"];
const META_KEY = "cruji-sync-meta";
const VISITOR_KEY = "cruji-visitor-id";
const PULL_EVERY_MS = 30_000;
const PUSH_DELAY_MS = 400;

type Meta = Record<string, { syncedAt: number; dirty: boolean }>;
type Reload = () => void;

const isLocal = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const reloaders: { prefix: string; fn: Reload }[] = [];
const rawSet = typeof window !== "undefined" ? window.localStorage.setItem.bind(window.localStorage) : () => {};
const rawGet = typeof window !== "undefined" ? window.localStorage.getItem.bind(window.localStorage) : () => null;
const rawRemove = typeof window !== "undefined" ? window.localStorage.removeItem.bind(window.localStorage) : () => {};

let meta: Meta = loadMeta();
let lastPull = Number(rawGet("cruji-sync-since") || 0);
let pushTimer: number | undefined;
let pushing = false;
let started = false;

function loadMeta(): Meta {
  try {
    return JSON.parse(rawGet(META_KEY) || "{}") as Meta;
  } catch {
    return {};
  }
}
function saveMeta() {
  try {
    rawSet(META_KEY, JSON.stringify(meta));
  } catch {
    // sin storage: se reintenta con lo que haya en memoria
  }
}

function deviceId() {
  return (rawGet(VISITOR_KEY) || "").slice(0, 40) || undefined;
}
const isShared = (key: string) => SHARED_PREFIXES.some((prefix) => key === prefix || key.startsWith(prefix));
const isDevice = (key: string) => DEVICE_KEYS.includes(key);
const isTracked = (key: string) => isShared(key) || isDevice(key);
// Clave en el servidor: los datos del equipo llevan su id para no pisarse entre equipos.
function serverKey(key: string) {
  return isDevice(key) ? "dev." + (deviceId() ?? "x") + "." + key : key;
}

// Una pantalla que guarda en memoria lo leido del equipo se registra aca para releer cuando llega algo nuevo.
export function onRemoteApplied(prefix: string, fn: Reload) {
  reloaders.push({ prefix, fn });
}

async function request(path: string, init?: RequestInit): Promise<Response | null> {
  const token = getToken();
  if (!token) return null;
  try {
    return await fetch(API_BASE_URL + path, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }
    });
  } catch {
    return null;
  }
}

function markDirty(key: string) {
  meta[key] = { syncedAt: meta[key]?.syncedAt ?? 0, dirty: true };
  saveMeta();
  schedulePush();
}

function schedulePush() {
  if (isLocal) return;
  window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void flush(), PUSH_DELAY_MS);
}

// Sube todo lo pendiente. Lo que falla queda marcado y se reintenta en el proximo ciclo.
export async function flush() {
  if (isLocal || pushing || !getToken()) return;
  pushing = true;
  try {
    for (const key of Object.keys(meta)) {
      if (!meta[key].dirty) continue;
      const value = rawGet(key);
      const response = await request("/cruji/sync/" + encodeURIComponent(serverKey(key)), {
        method: "PUT",
        body: JSON.stringify({ value: value ?? "", device: deviceId() }),
        keepalive: (value ?? "").length < 60_000
      });
      if (!response || !response.ok) continue;
      const data = (await response.json().catch(() => null)) as { updatedAt?: number } | null;
      meta[key] = { syncedAt: data?.updatedAt ?? Date.now(), dirty: false };
      saveMeta();
    }
  } finally {
    pushing = false;
  }
}

function parseArray(value: string | null): unknown[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Une lo del equipo con lo del servidor sin perder nada (historial de cierres y pedidos ya rendidos).
function mergeLists(key: string, serverValue: string): string | null {
  const local = parseArray(rawGet(key));
  const remote = parseArray(serverValue);
  const idOf = (item: unknown) => (typeof item === "string" ? item : item && typeof item === "object" && "id" in item ? String((item as { id: unknown }).id) : JSON.stringify(item));
  const seen = new Set<string>();
  const merged: unknown[] = [];
  for (const item of [...remote, ...local]) {
    const id = idOf(item);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(item);
  }
  if (key === "cruji-delivery-history") merged.sort((a, b) => Number((a as { at?: number }).at ?? 0) - Number((b as { at?: number }).at ?? 0));
  return JSON.stringify(merged.slice(-300));
}

function notify(key: string) {
  for (const item of reloaders) if (key.startsWith(item.prefix)) item.fn();
}

// Baja lo que cambio en el servidor. Si este equipo tiene un cambio sin subir, gana el del equipo.
export async function pull() {
  if (isLocal || !getToken()) return;
  const response = await request("/cruji/sync?since=" + lastPull);
  if (!response || !response.ok) return;
  const data = (await response.json().catch(() => null)) as { items?: Record<string, { value: string; updatedAt: number }>; latest?: number } | null;
  if (!data?.items) return;

  for (const [remoteKey, entry] of Object.entries(data.items)) {
    if (remoteKey.startsWith("dev.") || !isShared(remoteKey)) continue;
    const key = remoteKey;
    const isList = key === "cruji-delivery-history" || key.startsWith("cruji-delivery-settled-");
    // Un cambio de este equipo que todavia no subio gana, salvo en las listas: ahi se unen las dos.
    if (meta[key]?.dirty && !isList) continue;
    let next: string | null = entry.value;
    let dirty = false;
    if (isList) {
      next = mergeLists(key, entry.value);
      if (next !== entry.value) dirty = true;
    }
    const before = rawGet(key);
    if (next === null || next === "") {
      if (before !== null) rawRemove(key);
    } else if (before !== next) {
      rawSet(key, next);
    }
    meta[key] = { syncedAt: entry.updatedAt, dirty: dirty || Boolean(meta[key]?.dirty) };
    if ((before ?? "") !== (next ?? "")) notify(key);
  }
  if (typeof data.latest === "number" && data.latest > lastPull) {
    lastPull = data.latest;
    try {
      rawSet("cruji-sync-since", String(lastPull));
    } catch {
      // se vuelve a pedir todo, no pasa nada
    }
  }
  saveMeta();
  if (Object.values(meta).some((item) => item.dirty)) schedulePush();
}

// Lo que ya estaba guardado en el equipo antes de esta funcion tambien tiene que llegar al servidor.
function seedExisting() {
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key || !isTracked(key) || meta[key]) continue;
    meta[key] = { syncedAt: 0, dirty: true };
  }
  saveMeta();
}

function interceptStorage() {
  const proto = Storage.prototype;
  const originalSet = proto.setItem;
  const originalRemove = proto.removeItem;
  proto.setItem = function patchedSet(this: Storage, key: string, value: string) {
    originalSet.call(this, key, value);
    if (this === window.localStorage && isTracked(key)) markDirty(key);
  };
  proto.removeItem = function patchedRemove(this: Storage, key: string) {
    originalRemove.call(this, key);
    if (this === window.localStorage && isTracked(key)) markDirty(key);
  };
}

// Se llama una vez al abrir la app (con la sesion iniciada).
export function startCrujiSync() {
  if (started || isLocal || typeof window === "undefined") return;
  started = true;
  interceptStorage();
  seedExisting();
  void pull().then(() => flush());
  window.setInterval(() => {
    if (document.visibilityState === "visible") void pull().then(() => flush());
    else void flush();
  }, PULL_EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void pull().then(() => flush());
    else void flush();
  });
  window.addEventListener("pagehide", () => void flush());
  window.addEventListener("online", () => void flush());
}

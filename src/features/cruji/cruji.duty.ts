import { useSyncExternalStore } from "react";
import { businessDate } from "./cruji.format";
import { onRemoteApplied } from "./cruji.sync";

// Repartidores "activos hoy" y la caja inicial que se le dio a cada uno (18/12/2026, pedido explicito):
// en la pestaña Deliveries se activa a los que vinieron a trabajar; solo esos se ofrecen al mandar
// un pedido. Se guarda en este equipo (localStorage) y se reinicia solo con el dia comercial
// (corte 5 am): al otro dia hay que volver a activar a los que trabajan.
// Si despues se quiere que lo vean todos los equipos, hay que pasarlo al servidor.
const KEY = "cruji-delivery-duty";

type Duty = { day: string; active: number[]; change: Record<string, number> };

function today() {
  const date = businessDate();
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function read(): Duty {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) || "null") as Partial<Duty> | null;
    if (parsed && parsed.day === today() && Array.isArray(parsed.active) && parsed.change && typeof parsed.change === "object") {
      return { day: parsed.day, active: parsed.active.filter((id) => typeof id === "number"), change: parsed.change as Record<string, number> };
    }
  } catch {
    // sin datos validos: arranca vacio
  }
  return { day: today(), active: [], change: {} };
}

let current: Duty = typeof window !== "undefined" ? read() : { day: "", active: [], change: {} };
const listeners = new Set<() => void>();

function save(next: Duty) {
  current = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sin storage: dura mientras la pantalla siga abierta.
  }
  listeners.forEach((listener) => listener());
}

function fresh(): Duty {
  // Cambio de dia comercial con la app abierta: se descarta lo de ayer.
  if (current.day !== today()) current = { day: today(), active: [], change: {} };
  return current;
}

// Otro equipo cambio algo (se baja del servidor): se relee y se avisa a las pantallas.
onRemoteApplied(KEY, () => {
  current = read();
  listeners.forEach((listener) => listener());
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setCourierActive(id: number, active: boolean) {
  const duty = fresh();
  const others = duty.active.filter((item) => item !== id);
  save({ ...duty, active: active ? [...others, id] : others });
}

export function setCourierChange(id: number, amount: number) {
  const duty = fresh();
  const change = { ...duty.change };
  if (amount > 0) change[String(id)] = amount;
  else delete change[String(id)];
  save({ ...duty, change });
}

export function useCourierDuty() {
  const duty = useSyncExternalStore(subscribe, fresh);
  return {
    activeIds: duty.active,
    isActive: (id: number) => duty.active.includes(id),
    changeOf: (id: number) => duty.change[String(id)] ?? 0
  };
}

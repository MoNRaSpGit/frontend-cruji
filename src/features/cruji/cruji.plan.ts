// Plan (11/12/2026): se elige desde el menu del usuario y queda guardado en este equipo.
//   Plan 1: solo Nuevo pedido, Pedidos y Productos.
//   Plan 2: todas las pestañas.
export type CrujiPlan = 1 | 2;
const KEY = "cruji.plan";

export function getSavedPlan(): CrujiPlan {
  try {
    return localStorage.getItem(KEY) === "1" ? 1 : 2;
  } catch {
    return 2;
  }
}

export function savePlan(plan: CrujiPlan) {
  try {
    localStorage.setItem(KEY, String(plan));
  } catch {
    /* sin almacenamiento: queda solo en pantalla */
  }
}

// Pestañas que muestra el plan 1 (el plan 2 muestra todas).
// 11/12/2026: se suma Cuenta corriente al plan 1 (pedido explicito).
export const PLAN1_TABS = ["nuevo", "pedidos", "cuenta", "productos"];

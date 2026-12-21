import { COMBO_SAUCES, extraSaucesCost } from "./cruji.menu";
import type { OrderLine } from "./cruji.types";

// Cambiar las salsas de un renglon ya cargado (22/12/2026): el cliente pidio con 3 y quiere sumar una 4ta.
// Las salsas viven en "extras" ("Salsa de ajo x2") y en el nombre (" · salsa de ajo x2, salsa búfalo");
// el precio suma $40 por cada una (extraSaucesCost). Aca se reconstruye todo con el mismo formato
// que arma el selector de productos, asi la comanda y el ticket no notan la diferencia.
export const MAX_SAUCES = 9;

function sauceOf(extra: string): string | null {
  return COMBO_SAUCES.find((sauce) => extra === sauce || extra.startsWith(sauce + " x")) ?? null;
}

// Cuantas de cada salsa tiene hoy el renglon.
export function saucesOfLine(line: OrderLine): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const extra of line.extras ?? []) {
    const sauce = sauceOf(extra);
    if (!sauce) continue;
    const match = extra.match(/ x(\d+)$/);
    counts[sauce] = (counts[sauce] ?? 0) + (match ? Number(match[1]) : 1);
  }
  return counts;
}

export const totalSauces = (counts: Record<string, number>) => Object.values(counts).reduce((sum, n) => sum + n, 0);

// Devuelve el renglon con las salsas nuevas (nombre, extras y precio al dia).
export function withSauces(line: OrderLine, counts: Record<string, number>): OrderLine {
  const oldLabels = (line.extras ?? []).filter((extra) => sauceOf(extra));
  const newLabels = COMBO_SAUCES.filter((sauce) => (counts[sauce] ?? 0) > 0).map((sauce) => (counts[sauce] > 1 ? sauce + " x" + counts[sauce] : sauce));
  const oldSegment = oldLabels.length ? " · " + oldLabels.map((label) => label.toLowerCase()).join(", ") : "";
  const newSegment = newLabels.length ? " · " + newLabels.map((label) => label.toLowerCase()).join(", ") : "";
  let name = line.name;
  if (oldSegment && name.includes(oldSegment)) name = name.replace(oldSegment, newSegment);
  else if (newSegment) {
    // Sin salsas antes: van antes del " · sin ..." (igual que al armar el pedido).
    const sinAt = name.indexOf(" · sin ");
    name = sinAt >= 0 ? name.slice(0, sinAt) + newSegment + name.slice(sinAt) : name + newSegment;
  }
  const oldTotal = oldLabels.reduce((sum, label) => sum + (label.match(/ x(\d+)$/) ? Number(label.match(/ x(\d+)$/)![1]) : 1), 0);
  const price = line.price - extraSaucesCost(oldTotal) + extraSaucesCost(totalSauces(counts));
  return { ...line, name, price, extras: [...(line.extras ?? []).filter((extra) => !sauceOf(extra)), ...newLabels] };
}

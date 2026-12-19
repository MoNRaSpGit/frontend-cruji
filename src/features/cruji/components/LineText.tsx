import { comandaDetail } from "../cruji.print";
import type { OrderLine } from "../cruji.types";

// Renglon de un pedido "en escalerita" (11/12/2026): arriba el combo ("Combo 3"), abajo
// "con papas", abajo "con salsa de ajo, salsa de mostaza" (y "sin ..." si algo se saco).
// Un producto sin opciones (adicional, envio, recargo, bebida) se muestra como siempre.
export function lineParts(line: OrderLine): { title: string; rows: string[] } {
  const detail = comandaDetail(line);
  if (!detail) return { title: line.name, rows: [] };
  const rows: string[] = [];
  if (detail.reinforced) rows.push("💪 reforzado");
  if (detail.con.length) rows.push("con " + detail.con.join(", ").toLowerCase());
  if (detail.added.length) rows.push("con " + detail.added.join(", ").toLowerCase());
  // Del detalle solo se muestra lo que se saco ("sin ..."); el cambio de opcion ya esta en "con ...".
  for (const part of detail.note.split(" · ")) if (part.startsWith("sin ")) rows.push(part);
  return { title: line.baseName || line.name, rows };
}

export function LineText({ line }: { line: OrderLine }) {
  const { title, rows } = lineParts(line);
  return (
    <>
      <span className="line-title">{title}</span>
      {rows.map((row, index) => (
        <span key={index} className="line-sub">
          {row}
        </span>
      ))}
    </>
  );
}

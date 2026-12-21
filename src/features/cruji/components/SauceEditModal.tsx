import { useState } from "react";
import { EXTRA_SAUCE_PRICE, extraSaucesCost, saucesFor } from "../cruji.menu";
import { MAX_SAUCES, saucesOfLine, totalSauces } from "../cruji.sauces";
import { money } from "../cruji.format";
import type { OrderLine } from "../cruji.types";

// Cambiar las salsas de un renglon del pedido (22/12/2026). Si el renglon tiene varias unidades,
// se elige si el cambio es para todas o solo para una (ej: 2 combos, a uno le suman una salsa).
export function SauceEditModal({ line, category, onSave, onCancel }: { line: OrderLine; category: string; onSave: (counts: Record<string, number>, onlyOne: boolean) => void; onCancel: () => void }) {
  const [counts, setCounts] = useState<Record<string, number>>(() => saucesOfLine(line));
  const [onlyOne, setOnlyOne] = useState(false);
  const total = totalSauces(counts);
  function change(sauce: string, delta: number) {
    setCounts((current) => {
      if (delta > 0 && totalSauces(current) >= MAX_SAUCES) return current;
      return { ...current, [sauce]: Math.max(0, (current[sauce] ?? 0) + delta) };
    });
  }
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>🧂 Salsas · {line.baseName ?? line.name}</h2>
        <p className="hint">Cada salsa +{money(EXTRA_SAUCE_PRICE)} (el producto ya trae la suya).</p>
        <div className="sauce-lines">
          {saucesFor({ category }).map((sauce) => {
            const count = counts[sauce] ?? 0;
            return (
              <div key={sauce} className={count > 0 ? "sauce-line on" : "sauce-line"}>
                <span className="sauce-name">{sauce.replace("Salsa de ", "").replace("Salsa ", "")}</span>
                <div className="sauce-stepper">
                  <button type="button" aria-label={"Quitar " + sauce} disabled={count === 0} onClick={() => change(sauce, -1)}>
                    −
                  </button>
                  <b>{count}</b>
                  <button type="button" aria-label={"Agregar " + sauce} disabled={total >= MAX_SAUCES} onClick={() => change(sauce, 1)}>
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <p className="hint">{total === 0 ? "Sin salsa extra" : total + (total === 1 ? " salsa extra" : " salsas extra") + " · +" + money(extraSaucesCost(total))}</p>
        {line.qty > 1 && (
          <div className="seg">
            <button type="button" className={!onlyOne ? "on" : ""} onClick={() => setOnlyOne(false)}>
              Los {line.qty}
            </button>
            <button type="button" className={onlyOne ? "on" : ""} onClick={() => setOnlyOne(true)}>
              Solo 1
            </button>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn primary" data-enter-accept onClick={() => onSave(counts, line.qty > 1 && onlyOne)}>
            Guardar salsas
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

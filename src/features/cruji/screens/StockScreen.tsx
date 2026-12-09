import { useState } from "react";
import { productsOf, setStock, useCruji } from "../cruji.store";

// Pestaña "Stock" (01/12/2026): solo bebidas. Cada tarjeta muestra cuantas quedan;
// "Editar" fija el numero (cuando cuenta la heladera) y cada venta lo va bajando
// sola. Nunca bloquea una venta: si queda en negativo se ve en rojo.
const STOCK_CATEGORY = "bebidas";

export function StockScreen() {
  const cruji = useCruji();
  const drinks = productsOf(cruji).filter((item) => item.category.trim().toLowerCase() === STOCK_CATEGORY);
  const stock = cruji.stock ?? {};
  const [editingId, setEditingId] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  function startEdit(id: string, current: number) {
    setEditingId(id);
    setValue(String(Math.max(0, current)));
  }

  async function save(id: string) {
    const qty = Number(value);
    if (!value.trim() || !Number.isInteger(qty) || qty < 0) return;
    setSaving(true);
    const ok = await setStock(id, qty);
    setSaving(false);
    if (ok) setEditingId(null);
  }

  return (
    <section className="stock">
      <h2>Stock de bebidas</h2>
      <p className="hint">Tocá “Editar” y poné cuántas hay. Cada vez que vendas una, se descuenta sola.</p>
      {drinks.length === 0 && <p className="hint">No hay bebidas cargadas. Agregalas en Productos, categoría “Bebidas”.</p>}
      <div className="stock-grid">
        {drinks.map((item) => {
          const qty = stock[item.id] ?? 0;
          const tone = qty < 0 ? "bad" : qty === 0 ? "zero" : "";
          return (
            <div key={item.id} className={"stock-card " + tone}>
              <b className="stock-name">{item.name}</b>
              {editingId === item.id ? (
                <>
                  <input
                    className="stock-input"
                    inputMode="numeric"
                    autoFocus
                    autoComplete="off"
                    value={value}
                    onChange={(event) => setValue(event.target.value.replace(/[^\d]/g, ""))}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void save(item.id);
                    }}
                  />
                  <div className="row">
                    <button type="button" className="btn small primary" disabled={saving} onClick={() => void save(item.id)}>
                      Guardar
                    </button>
                    <button type="button" className="btn small" onClick={() => setEditingId(null)}>
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="stock-qty">{qty}</span>
                  <small className="hint">{qty < 0 ? "Vendiste más de lo cargado: contá y editá" : qty === 0 ? "Sin stock" : qty === 1 ? "Queda 1" : "Quedan " + qty}</small>
                  <button type="button" className="btn small" onClick={() => startEdit(item.id, qty)}>
                    Editar
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

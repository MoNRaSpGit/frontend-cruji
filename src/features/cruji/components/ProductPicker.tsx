import { EXTRA_COST_ENABLED } from "../cruji.features";
import { useState } from "react";
import { LineText } from "./LineText";
import { SauceEditModal } from "./SauceEditModal";
import { withSauces } from "../cruji.sauces";
import { canFries, canReinforce, EXTRA_SAUCE_PRICE, FRIES_LABEL, FRIES_PRICE, extraSaucesCost, pizzaExtrasFor, REINFORCED_LABEL, REINFORCED_PRICE, saucesFor } from "../cruji.menu";
import { money } from "../cruji.format";
import { categoriesOf, productsOf, useCruji } from "../cruji.store";
import type { OrderLine, Product } from "../cruji.types";

// searchOnly (20/11/2026): para Editar pedido, solo el buscador; los productos
// aparecen recien cuando se escribe algo.
type Props = { lines: OrderLine[]; onChange: (lines: OrderLine[]) => void; searchOnly?: boolean };

// Variantes (19/11/2026): un producto "Base · Variante" (ej: "Pizza Muzzarella · 1M")
// se agrupa con los demas de la misma base. Sin " · " es un producto suelto.
type ProductGroup = { base: string; items: Product[] };
// Ingrediente "A / B": devuelve las opciones (se elige una sola). Si no, null.
function choiceOptions(item: string): string[] | null {
  const options = item.split("/").map((value) => value.trim()).filter(Boolean);
  return options.length > 1 ? options : null;
}
// Sin tildes ni mayusculas, para buscar ("jamon" encuentra "Jamón").
function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
const VARIANT_SEP = " · ";
function baseOf(name: string) {
  const index = name.indexOf(VARIANT_SEP);
  return index === -1 ? name : name.slice(0, index);
}
function variantOf(name: string) {
  const index = name.indexOf(VARIANT_SEP);
  return index === -1 ? name : name.slice(index + VARIANT_SEP.length);
}
function groupProducts(items: Product[]): ProductGroup[] {
  const groups: ProductGroup[] = [];
  for (const item of items) {
    const base = baseOf(item.name);
    const found = groups.find((group) => group.base === base);
    if (found) found.items.push(item);
    else groups.push({ base, items: [item] });
  }
  return groups;
}

// Menu tocable + carrito. Lo usan Mesas (levantar pedido) y Caja (nuevo pedido).
// Productos y categorias salen de "Productos" (18/11/2026).
export function ProductPicker({ lines, onChange, searchOnly = false }: Props) {
  const cruji = useCruji();
  const MENU = productsOf(cruji);
  const MENU_CATEGORIES = categoriesOf(cruji);
  const [pickedCategory, setCategory] = useState<string>("");
  // Los productos llegan del servidor un instante despues de abrir: si todavia no
  // se eligio categoria (o ya no existe), se muestra la primera.
  const category = MENU_CATEGORIES.includes(pickedCategory) ? pickedCategory : (MENU_CATEGORIES[0] ?? "");
  // Buscadores (20/11/2026): uno de productos (busca en todas las categorias) y
  // uno chico en la ventana de agregados de pizza.
  const [search, setSearch] = useState("");
  const [extraSearch, setExtraSearch] = useState("");
  const searchKey = normalize(search);
  const visibleProducts = searchKey ? MENU.filter((item) => normalize(item.name).includes(searchKey)) : MENU.filter((item) => item.category === category);

  const [extrasFor, setExtrasFor] = useState<Product | null>(null);
  const [variantsFor, setVariantsFor] = useState<ProductGroup | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  // Ingredientes destildados ("va SIN ...") del producto abierto (18/11/2026).
  const [removed, setRemoved] = useState<string[]>([]);
  // Eleccion en ingredientes "A / B" (clave = el ingrediente tal cual).
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [modalNote, setModalNote] = useState("");
  // "Reforzado" (19/12/2026) del producto abierto.
  const [reinforced, setReinforced] = useState(false);
  // "Con papas" (27/12/2026) del sándwich abierto: por defecto NO lleva.
  const [fries, setFries] = useState(false);
  // Salsas del combo abierto (11/12/2026): cantidad de cada una (se pueden repetir; la 1ra va incluida).
  const [sauceCounts, setSauceCounts] = useState<Record<string, number>>({});
  const sauceTotal = Object.values(sauceCounts).reduce((sum, n) => sum + n, 0);
  function changeSauce(sauce: string, delta: number) {
    setSauceCounts((current) => {
      const total = Object.values(current).reduce((sum, n) => sum + n, 0);
      const next = Math.max(0, (current[sauce] ?? 0) + delta);
      if (delta > 0 && total >= 9) return current;
      return { ...current, [sauce]: next };
    });
  }
  // "Salsa de ajo x2" (repetida) / "Salsa búfalo"; en el orden del menu.
  function sauceLabels(product: Product): string[] {
    return saucesFor(product).flatMap((sauce) => ((sauceCounts[sauce] ?? 0) > 0 ? [sauceCounts[sauce] > 1 ? sauce + " x" + sauceCounts[sauce] : sauce] : []));
  }

  // Suma una linea; si ya existe igual (mismo producto, extras y "sin") sube la cantidad.
  function addLine(product: Product, extraIds: string[], removedOnly: string[] = [], swaps: { from: string; to: string }[] = [], itemNote = "", sauceList: string[] = [], sauceQty = 0, strong = false, withFries = false) {
    const extras = pizzaExtrasFor(product).filter((extra) => extraIds.includes(extra.id));
    const extraCost = extras.reduce((sum, extra) => sum + extra.cost, 0);
    let name = extras.length ? product.name + " + " + extras.map((extra) => extra.label.toLowerCase()).join(", ") : product.name;
    if (strong) name += " · reforzado";
    if (withFries) name += " · con papas";
    if (swaps.length) name += " · con " + swaps.map((swap) => swap.to.toLowerCase()).join(", ");
    if (sauceList.length) name += " · " + sauceList.map((sauce) => sauce.toLowerCase()).join(", ");
    if (removedOnly.length) name += " · sin " + removedOnly.join(", ");
    // En la comanda: "SIN Cheddar" + "[+] Muzzarella".
    const removedItems = [...removedOnly, ...swaps.map((swap) => swap.from)];
    const swapExtras = swaps.map((swap) => swap.to);
    const price = product.price + extras.reduce((sum, extra) => sum + extra.price, 0) + extraSaucesCost(sauceQty) + (strong ? REINFORCED_PRICE : 0) + (withFries ? FRIES_PRICE : 0);
    // Suma al renglon igual (mismo nombre y misma nota); si no, renglon nuevo.
    const note = itemNote.trim() || undefined;
    const sameIndex = lines.findIndex((line) => line.name === name && (line.note ?? "") === (note ?? ""));
    if (sameIndex >= 0) onChange(lines.map((line, i) => (i === sameIndex ? { ...line, qty: line.qty + 1 } : line)));
    else
      onChange([
        ...lines,
        { productId: product.id, name, baseName: product.name, price, qty: 1, extras: [...(strong ? [REINFORCED_LABEL] : []), ...(withFries ? [FRIES_LABEL] : []), ...extras.map((extra) => extra.label), ...swapExtras, ...sauceList], removed: removedItems, extraCost, note }
      ]);
  }

  // Todo lo que se puede reforzar abre la ventanita (19/12/2026), igual que lo que
  // tiene ingredientes o extras; las bebidas se agregan directo.
  function tapProduct(product: Product) {
    // Los combos abren la ventanita aunque no tengan ingredientes: ahi se eligen las salsas (17/12/2026).
    if (canReinforce(product) || product.category === "Pizzas" || (product.ingredients?.length ?? 0) > 0 || saucesFor(product).length > 0) {
      setChosen([]);
      setExtraSearch("");
      setRemoved([]);
      setPicks({});
      setSauceCounts({});
      setModalNote("");
      setReinforced(false);
      setFries(false);
      setExtrasFor(product);
    } else {
      addLine(product, []);
    }
  }

  const [extraOpen, setExtraOpen] = useState(false);
  const [extraDesc, setExtraDesc] = useState("");
  const [extraAmount, setExtraAmount] = useState("");

  function addExtraCost() {
    const description = extraDesc.trim();
    const amount = Math.round(Number(extraAmount));
    if (!description || !amount) return;
    let name = "Adicional: " + description;
    // Si ya hay uno con la misma descripcion, se diferencia para no pisarlo.
    while (lines.some((line) => line.name === name)) name += " ";
    onChange([...lines, { productId: "adicional", name, baseName: description, price: amount, qty: 1, extras: [], removed: [] }]);
    setExtraDesc("");
    setExtraAmount("");
    setExtraOpen(false);
  }

  // Por posicion (20/11/2026): dos renglones con el mismo nombre pueden tener notas distintas.
  function setQty(index: number, qty: number) {
    onChange(qty > 0 ? lines.map((line, i) => (i === index ? { ...line, qty } : line)) : lines.filter((_, i) => i !== index));
  }

  const [noteFor, setNoteFor] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  function startNote(index: number) {
    setNoteDraft(lines[index]?.note ?? "");
    setNoteFor(index);
  }
  function saveNote(index: number) {
    const note = noteDraft.trim();
    onChange(lines.map((line, i) => (i === index ? { ...line, note: note || undefined } : line)));
    setNoteFor(null);
  }

  // Salsas de un renglon ya cargado (22/12/2026): se cambian sin borrar y volver a cargar el combo.
  const [saucesIndex, setSaucesIndex] = useState<number | null>(null);
  function saveSauces(index: number, counts: Record<string, number>, onlyOne: boolean) {
    const line = lines[index];
    if (!line) return;
    const updated = withSauces({ ...line, qty: onlyOne ? 1 : line.qty }, counts);
    const rest = onlyOne ? lines.map((item, i) => (i === index ? { ...item, qty: item.qty - 1 } : item)) : lines.filter((_, i) => i !== index);
    // Si ya hay un renglon igual (mismo nombre y nota), se suma a ese.
    const twin = rest.findIndex((item) => item.name === updated.name && (item.note ?? "") === (updated.note ?? ""));
    if (twin >= 0) onChange(rest.map((item, i) => (i === twin ? { ...item, qty: item.qty + updated.qty } : item)));
    else onChange(onlyOne ? [...rest.slice(0, index + 1), updated, ...rest.slice(index + 1)] : [...rest.slice(0, index), updated, ...rest.slice(index)]);
    setSaucesIndex(null);
  }
  const sauceProduct = saucesIndex !== null && lines[saucesIndex] ? MENU.find((item) => item.id === lines[saucesIndex].productId) : undefined;

  const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0);

  return (
    <div className="picker">
      {/* 10/12/2026 Cruji: son pocos combos, se ven directo (sin buscador) en Nuevo pedido; el buscador queda solo para Editar pedido. */}
      {searchOnly && <input className="picker-search" placeholder="🔎 Buscar producto (ej: combo 3)" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />}
      {!searchKey && !searchOnly && MENU_CATEGORIES.length > 1 && (
      <div className="chips">
        {MENU_CATEGORIES.map((name) => (
          <button key={name} type="button" className={category === name ? "chip on" : "chip"} onClick={() => setCategory(name)}>
            {name}
          </button>
        ))}
      </div>
      )}

      <div className="tiles">
        {searchKey && visibleProducts.length === 0 ? <p className="hint">No hay productos con "{search}".</p> : null}
        {(searchOnly && !searchKey ? [] : groupProducts(visibleProducts)).map((group) => {
          const first = group.items[0];
          const qty = lines.filter((line) => group.items.some((item) => item.id === line.productId)).reduce((sum, line) => sum + line.qty, 0);
          const prices = group.items.map((item) => item.price);
          const single = group.items.length === 1;
          return (
            <button
              key={group.base}
              type="button"
              className={qty > 0 ? "tile picked" : "tile"}
              onClick={() => (single ? tapProduct(first) : setVariantsFor(group))}
            >
              <span className="tile-emoji">{first.emoji}</span>
              <strong>{group.base}</strong>
              {single && first.ingredients && first.ingredients.length > 0 ? <span className="tile-ingredients">{first.ingredients.join(", ")}</span> : null}
              {!single ? <span className="tile-ingredients">{group.items.map((item) => variantOf(item.name)).join(" · ")}</span> : null}
              <span className="tile-price">{single ? money(first.price) : "desde " + money(Math.min(...prices))}</span>
              {qty > 0 && <span className="tile-badge">{qty}</span>}
            </button>
          );
        })}
      </div>

      {/* 19/11/2026: productos con variantes (x1/x2/x3, 1/2M/1M, lata/litro...)
          salen como uno solo; al tocarlo se elige la variante. */}
      {variantsFor && (
        <div className="modal-backdrop" onClick={() => setVariantsFor(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>
              {variantsFor.items[0].emoji} {variantsFor.base}
            </h2>
            <div className="extras">
              {variantsFor.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="extra"
                  onClick={() => {
                    setVariantsFor(null);
                    tapProduct(item);
                  }}
                >
                  <span>{variantOf(item.name)}</span>
                  <b>{money(item.price)}</b>
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setVariantsFor(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="cart">
        <h3>Pedido</h3>
        {lines.length === 0 && <p className="hint">Tocá los productos para agregarlos.</p>}
        {lines.map((line, index) => (
          <div key={line.name + "|" + (line.note ?? "") + "|" + index} className="cart-row">
            <span className="cart-name">
              <span><LineText line={line} /></span>
              {/* Nota de este producto (20/11/2026): opcional, se toca ✎. */}
              {noteFor === index ? (
                <input
                  className="cart-note-input"
                  autoFocus
                  maxLength={160}
                  placeholder="Nota (ej: bien cocida)"
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  onBlur={() => saveNote(index)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") saveNote(index);
                    if (event.key === "Escape") setNoteFor(null);
                  }}
                />
              ) : line.note ? (
                <button type="button" className="cart-note" onClick={() => startNote(index)}>
                  📝 {line.note}
                </button>
              ) : (
                <button type="button" className="cart-note add" onClick={() => startNote(index)}>
                  ✎ nota
                </button>
              )}
              {/* Salsas (22/12/2026): solo los combos. */}
              {MENU.some((item) => item.id === line.productId && saucesFor(item).length > 0) && (
                <button type="button" className="cart-note" onClick={() => setSaucesIndex(index)}>
                  🧂 salsas
                </button>
              )}
            </span>
            <div className="stepper">
              <button type="button" onClick={() => setQty(index, line.qty - 1)} aria-label="Menos">
                −
              </button>
              <b>{line.qty}</b>
              <button type="button" onClick={() => setQty(index, line.qty + 1)} aria-label="Más">
                +
              </button>
            </div>
            <b className="cart-sum">{money(line.price * line.qty)}</b>
          </div>
        ))}
        {/* Costo adicional (19/11/2026): un monto suelto con descripcion (ej:
            "3 salsas" + $200). Va como un renglon mas del pedido, sin costo. */}
        {!EXTRA_COST_ENABLED ? null : extraOpen ? (
          <div className="extra-cost">
            <input placeholder="Descripción (ej: 3 salsas)" autoComplete="off" value={extraDesc} onChange={(event) => setExtraDesc(event.target.value)} />
            <input
              placeholder="Monto"
              inputMode="numeric"
              autoComplete="off"
              value={extraAmount}
              onChange={(event) => setExtraAmount(event.target.value.replace(/[^\d]/g, ""))}
            />
            <div className="row">
              <button type="button" className="btn primary small" onClick={addExtraCost} disabled={!extraDesc.trim() || !Number(extraAmount)}>
                Agregar
              </button>
              <button type="button" className="btn small" onClick={() => setExtraOpen(false)}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="kind-toggle" onClick={() => setExtraOpen(true)}>
            + Costo adicional
          </button>
        )}
        <div className="cart-total">
          <span>Total</span>
          <b>{money(total)}</b>
        </div>
      </div>

      {saucesIndex !== null && sauceProduct && lines[saucesIndex] && (
        <SauceEditModal line={lines[saucesIndex]} category={sauceProduct.category} onSave={(counts, onlyOne) => saveSauces(saucesIndex, counts, onlyOne)} onCancel={() => setSaucesIndex(null)} />
      )}

      {extrasFor && (
        <div className="modal-backdrop" onClick={() => setExtrasFor(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>
              {extrasFor.emoji} {extrasFor.name}
            </h2>
            {canReinforce(extrasFor) && (
              <div className="extras">
                <button type="button" className={reinforced ? "extra on" : "extra"} aria-pressed={reinforced} onClick={() => setReinforced(!reinforced)}>
                  <span>{reinforced ? "✓ " : ""}💪 Reforzado</span>
                  <b>+ {money(REINFORCED_PRICE)}</b>
                </button>
              </div>
            )}
            {canFries(extrasFor) && (
              <div className="extras">
                <button type="button" className={fries ? "extra on" : "extra"} aria-pressed={fries} onClick={() => setFries(!fries)}>
                  <span>{fries ? "✓ " : ""}🍟 Con papas</span>
                  <b>+ {money(FRIES_PRICE)}</b>
                </button>
              </div>
            )}
            {(extrasFor.ingredients?.length ?? 0) > 0 && (
              <>
                <p className="hint">{extrasFor.ingredients!.every((item) => !!choiceOptions(item)) ? "Elegí una opción:" : "Ingredientes: destildá lo que va SIN."}</p>
                <div className="extras">
                  {extrasFor.ingredients!.map((item) => {
                    // "A / B" (20/11/2026): se elige uno de los dos (ej: Cheddar / Muzzarella).
                    const options = choiceOptions(item);
                    if (options) {
                      const picked = picks[item] ?? options[0];
                      // Opciones lado a lado: la elegida va llena de color con ✓; la otra, gris neutra.
                      return (
                        <div className="choice-row" key={item} role="radiogroup">
                          {options.map((option) => (
                            <button
                              key={option}
                              type="button"
                              role="radio"
                              aria-checked={picked === option}
                              className={picked === option ? "choice on" : "choice"}
                              onClick={() => setPicks({ ...picks, [item]: option })}
                            >
                              <i aria-hidden="true">{picked === option ? "✓" : ""}</i>
                              <span>{option}</span>
                            </button>
                          ))}
                        </div>
                      );
                    }
                    const on = !removed.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        className={on ? "extra on" : "extra off"}
                        onClick={() => setRemoved(on ? [...removed, item] : removed.filter((value) => value !== item))}
                      >
                        <span>{on ? "✓ " + item : "SIN " + item}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {saucesFor(extrasFor).length > 0 && (
              <>
                <p className="hint">Salsas extra (el producto ya trae la suya): cada una +{money(EXTRA_SAUCE_PRICE)}</p>
                <div className="sauce-lines">
                  {saucesFor(extrasFor).map((sauce) => {
                    const count = sauceCounts[sauce] ?? 0;
                    return (
                      <div key={sauce} className={count > 0 ? "sauce-line on" : "sauce-line"}>
                        <span className="sauce-name">{sauce.replace("Salsa de ", "").replace("Salsa ", "")}</span>
                        <div className="sauce-stepper">
                          <button type="button" aria-label={"Quitar " + sauce} disabled={count === 0} onClick={() => changeSauce(sauce, -1)}>
                            −
                          </button>
                          <b>{count}</b>
                          <button type="button" aria-label={"Agregar " + sauce} disabled={sauceTotal >= 9} onClick={() => changeSauce(sauce, 1)}>
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="hint">
                  {sauceTotal === 0 ? "Sin salsa extra" : sauceTotal + (sauceTotal === 1 ? " salsa extra" : " salsas extra") + " · +" + money(extraSaucesCost(sauceTotal))}
                </p>
              </>
            )}
            {extrasFor.category === "Pizzas" && <p className="hint">¿Querés agregarle algo?</p>}
            {pizzaExtrasFor(extrasFor).length > 0 && (
              <input className="picker-search small" placeholder="🔎 Buscar agregado (ej: ja)" autoComplete="off" value={extraSearch} onChange={(event) => setExtraSearch(event.target.value)} />
            )}
            <div className="extras">
              {pizzaExtrasFor(extrasFor)
                .filter((extra) => chosen.includes(extra.id) || normalize(extra.label).includes(normalize(extraSearch)))
                .map((extra) => {
                const on = chosen.includes(extra.id);
                return (
                  <button
                    key={extra.id}
                    type="button"
                    className={on ? "extra on" : "extra"}
                    onClick={() => setChosen(on ? chosen.filter((id) => id !== extra.id) : [...chosen, extra.id])}
                  >
                    <span>{on ? "✓ " : ""}{extra.label}</span>
                    <b>+ {money(extra.price)}</b>
                  </button>
                );
              })}
            </div>
            {/* Nota de este producto (20/11/2026), opcional. */}
            <input
              className="picker-search small"
              maxLength={160}
              placeholder="📝 Nota para este producto (opcional, ej: bien cocida)"
              autoComplete="off"
              value={modalNote}
              onChange={(event) => setModalNote(event.target.value)}
            />
            <div className="modal-actions">
              <button
                type="button"
                className="btn primary"
                data-enter-accept
                onClick={() => {
                  // Opcion elegida distinta de la primera: va "con X" (y SIN la primera).
                  const swaps = (extrasFor.ingredients ?? [])
                    .map((item) => ({ options: choiceOptions(item), picked: picks[item] }))
                    .filter((entry): entry is { options: string[]; picked: string } => !!entry.options && !!entry.picked && entry.picked !== entry.options[0])
                    .map((entry) => ({ from: entry.options[0], to: entry.picked }));
                  addLine(extrasFor, chosen, removed, swaps, modalNote, sauceLabels(extrasFor), sauceTotal, reinforced, fries);
                  setExtrasFor(null);
                }}
              >
                Agregar · {money(extrasFor.price + pizzaExtrasFor(extrasFor).filter((extra) => chosen.includes(extra.id)).reduce((sum, extra) => sum + extra.price, 0) + extraSaucesCost(sauceTotal) + (reinforced ? REINFORCED_PRICE : 0) + (fries ? FRIES_PRICE : 0))}
              </button>
              <button type="button" className="btn" onClick={() => setExtrasFor(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

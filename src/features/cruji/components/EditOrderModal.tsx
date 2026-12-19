import { useState } from "react";
import { ProductPicker } from "./ProductPicker";
import { DISCOUNT_PRODUCT_ID, discountLine, discountPct, isSpecialLine, pizzaExtrasFor, SHIPPING_OPTIONS, SHIPPING_PRODUCT_ID, SURCHARGE_PRODUCT_ID, surchargePct } from "../cruji.menu";
import { editOrder, productsOf, useCruji } from "../cruji.store";
import { ACCOUNTS_ENABLED } from "../cruji.features";
import type { Order, OrderLine, Payment } from "../cruji.types";

const PAYMENT_OPTIONS: Array<[Payment, string]> = [
  ["efectivo", "Efectivo"],
  ["tarjeta", "POS"],
  ["transferencia", "Transferencia"],
  ["cuenta", "Cuenta corriente"]
];

// Editar pedido (20/11/2026): se cambian los productos (sumar otra coca, sacar
// algo) y se recalculan total y ganancia. Desde el 19/12/2026 tambien se cambia el medio de pago
// (ej: dijo efectivo y termino pagando por transferencia o a cuenta). Cliente y entrega no cambian,
// salvo al pasar a cuenta corriente, donde se elige a nombre de quien se anota.
export function EditOrderModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const cruji = useCruji();
  const products = productsOf(cruji);
  // El costo de los agregados de pizza no viene guardado en el renglon: se
  // recalcula con la lista de agregados de ese tamaño.
  // Costo de envio (20/11/2026): se edita aparte, no como un producto.
  const [shipping, setShipping] = useState<number>(() => order.lines.find((line) => line.productId === SHIPPING_PRODUCT_ID)?.price ?? 0);
  const [lines, setLines] = useState<OrderLine[]>(() =>
    order.lines.filter((line) => !isSpecialLine(line)).map((line) => {
      const product = products.find((item) => item.id === line.productId);
      const extras = product ? pizzaExtrasFor(product) : [];
      const extraCost = (line.extras ?? []).reduce((sum, label) => sum + (extras.find((extra) => extra.label === label)?.cost ?? 0), 0);
      return { ...line, extraCost };
    })
  );
  const [saving, setSaving] = useState(false);
  const [payment, setPayment] = useState<Payment>(order.payment);
  const [accountName, setAccountName] = useState(order.clientName);
  const paymentChanged = payment !== order.payment || (payment === "cuenta" && accountName.trim() !== order.clientName);
  const needsName = payment === "cuenta" && !accountName.trim();
  // Recargo de tarjeta (02/12/2026): se recalcula con el mismo % sobre los productos nuevos.
  const surchargeOld = order.lines.find((line) => line.productId === SURCHARGE_PRODUCT_ID);
  const pct = surchargeOld ? surchargePct(surchargeOld.name) : null;
  const productsSubtotal = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  // Descuento (03/12/2026): mismo % sobre los productos nuevos; el recargo va despues.
  const discountOld = order.lines.find((line) => line.productId === DISCOUNT_PRODUCT_ID);
  const dPct = discountOld ? discountPct(discountOld.name) : null;
  const discount = dPct ? discountLine(productsSubtotal, dPct) : null;
  const afterDiscount = productsSubtotal + (discount?.price ?? 0);
  // El recargo es solo del POS: si cambia a otro medio, se va.
  const surcharge = surchargeOld && pct && payment === "tarjeta" ? { ...surchargeOld, price: Math.round((afterDiscount * pct) / 100), qty: 1 } : null;
  const total = afterDiscount + (surcharge?.price ?? 0) + shipping;

  async function save() {
    if (lines.length === 0 || saving || needsName) return;
    setSaving(true);
    const withShipping = [
      ...lines,
      ...(discount && discount.price < 0 ? [discount] : []),
      ...(surcharge && surcharge.price > 0 ? [surcharge] : []),
      ...(shipping > 0 ? [{ productId: SHIPPING_PRODUCT_ID, name: "Costo de envío", price: shipping, qty: 1, extras: [], removed: [] }] : [])
    ];
    const ok = await editOrder(order.id, withShipping, paymentChanged ? { payment, clientName: accountName.trim() } : undefined);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal edit-order-modal" onClick={(event) => event.stopPropagation()}>
        <h2>Editar pedido #{order.number}</h2>
        <ProductPicker lines={lines} onChange={setLines} searchOnly />
        {lines.length === 0 && <p className="error">El pedido quedó vacío. Si no va más, usá "Anular pedido".</p>}
        {discount ? <p className="hint">🏷 {discount.name}: − $ {Math.abs(discount.price).toLocaleString("es-UY")} (se recalcula solo)</p> : null}
        {surcharge ? <p className="hint">💳 {surcharge.name}: $ {surcharge.price.toLocaleString("es-UY")} (se recalcula solo)</p> : null}
        <p className="hint">💵 Medio de pago</p>
        <div className="seg">
          {PAYMENT_OPTIONS.filter(([value]) => ACCOUNTS_ENABLED || value !== "cuenta").map(([value, label]) => (
            <button key={value} type="button" className={payment === value ? "on" : ""} onClick={() => setPayment(value)}>
              {label}
            </button>
          ))}
        </div>
        {payment === "cuenta" && (
          <>
            <select className="client-select" value={cruji.clients.some((client) => client.name === accountName) ? accountName : ""} onChange={(event) => setAccountName(event.target.value)}>
              <option value="" disabled>
                Elegí el cliente al que se le anota
              </option>
              {cruji.clients.map((client) => (
                <option key={client.id} value={client.name}>
                  {client.name}
                </option>
              ))}
            </select>
            <input placeholder="O escribí un nombre nuevo" autoComplete="off" value={accountName} onChange={(event) => setAccountName(event.target.value)} />
            {needsName && <p className="error">Elegí o escribí el cliente para la cuenta corriente.</p>}
          </>
        )}
        <p className="hint">🛵 Costo de envío</p>
        <div className="shipping-options">
          {SHIPPING_OPTIONS.map((value) => (
            <button key={value} type="button" className={shipping === value ? "kind-toggle on" : "kind-toggle"} onClick={() => setShipping(value)}>
              {value === 0 ? "Sin envío" : "$ " + value}
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn primary" disabled={saving || lines.length === 0 || needsName} onClick={() => void save()}>
            {saving ? "Guardando…" : "Guardar cambios · $ " + Math.round(total).toLocaleString("es-UY")}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { ProductPicker } from "../components/ProductPicker";
import { PrintModal } from "../components/PrintModal";
import { createOrder, startRegister, useCruji } from "../cruji.store";
import { ACCOUNTS_ENABLED, PRINTING_ENABLED, SIMPLE_MODE } from "../cruji.features";
import type { Order, OrderLine, Payment } from "../cruji.types";
import { SHIPPING_PRODUCT_ID, surchargeLine, type CardType } from "../cruji.menu";
import { getDefaultCopies, setDefaultCopies, type Copies } from "../cruji.print";
import { clearResumeRequest, pauseOrder, takePausedOrder, useResumeRequest } from "../cruji.paused";
import { showNotice } from "../../../shared/state/dialog";

// Opciones del costo de envio que se preguntan al ingresar un delivery (22/12/2026).
const SHIPPING_CHOICES = [0, 30, 60] as const;

// La caja ingresa el pedido que llega por WhatsApp o en el mostrador.
export function NuevoPedidoScreen({ onCreated }: { onCreated: () => void }) {
  const { clients, register } = useCruji();
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  // Boton "Mostrador" (19/12/2026): el pedido lo levantan en el local.
  const [counter, setCounter] = useState(false);
  const [payment, setPayment] = useState<Payment>("efectivo");
  // POS (02/12/2026): debito +7% o credito +15%.
  const [card, setCard] = useState<CardType>("sin");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [finalizing, setFinalizing] = useState(false);
  // Costo de envio (22/12/2026, pedido explicito): se pregunta antes de guardar e imprimir cuando el pedido
  // es delivery (tiene direccion). Por defecto $0; el envio es siempre del repartidor.
  const [shipping, setShipping] = useState<number>(0);
  const [copies, setCopies] = useState<Copies>(getDefaultCopies);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Order | null>(null);

  const [saving, setSaving] = useState(false);
  const [pauseNotice, setPauseNotice] = useState("");
  // Retomar (19/12/2026): lo pide el aviso flotante (PausedOrdersPopup) desde cualquier pestaña.
  const resumeId = useResumeRequest();

  // ---- Pedidos en pausa (19/12/2026, igual que EME) ----
  const hasDraft = lines.length > 0 || Boolean(clientName.trim() || address.trim() || note.trim());

  function clearForm() {
    setLines([]);
    setNote("");
    setClientName("");
    setPhone("");
    setAddress("");
    setCounter(false);
    setMissing("");
    setPayment("efectivo");
    setCard("sin");
    setError("");
  }

  function pauseCurrent(): boolean {
    if (!hasDraft) return true;
    if (!pauseOrder({ clientName, phone, address, counter, payment, card, note, lines })) {
      void showNotice("Ya tenés 10 pedidos en pausa. Retomá o descartá alguno antes.");
      return false;
    }
    clearForm();
    return true;
  }

  function handlePause() {
    if (!hasDraft) return;
    const label = clientName.trim() || "El pedido";
    if (pauseCurrent()) setPauseNotice(`⏸ ${label} quedó en pausa. Ya podés armar otro.`);
  }

  // Retomar: si habia otro pedido a medio armar, ese pasa a la pausa (se intercambian).
  function handleResume(id: string) {
    if (hasDraft && !pauseCurrent()) return;
    const draft = takePausedOrder(id);
    if (!draft) return;
    setClientName(draft.clientName);
    setPhone(draft.phone);
    setAddress(draft.address);
    setCounter(draft.counter);
    setPayment(draft.payment);
    setCard(draft.card);
    setNote(draft.note);
    setLines(draft.lines);
    setMissing("");
    setError("");
    setPauseNotice(`▶ Retomaste ${draft.clientName.trim() || "el pedido"}.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    if (!resumeId) return;
    clearResumeRequest();
    handleResume(resumeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeId]);
  // Lo que falta para ingresar (19/12/2026): se marca en rojo y se lleva la pantalla hasta ahi.
  const [missing, setMissing] = useState<"" | "address" | "client" | "product">("");
  const missingAddress = missing === "address" && !address.trim() && !counter;
  const missingClient = missing === "client" && !clientName.trim();
  const missingProduct = missing === "product" && lines.length === 0;
  function pointAt(what: "address" | "client" | "product") {
    setMissing(what);
    setError("");
    requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>(what === "product" ? ".new-order .tiles" : '.new-order [data-field="' + what + '"]');
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
      element?.focus({ preventScroll: true }); // en los campos queda el cursor titilando
    });
  }

  // Caja sin iniciar (20/11/2026): al ingresar el pedido se pide el monto de la
  // caja inicial; "Seguir sin caja" la deja en $0. Despues sigue el pedido.
  const [askRegister, setAskRegister] = useState(false);
  const [registerDraft, setRegisterDraft] = useState("");
  const [startingRegister, setStartingRegister] = useState(false);

  async function startAndContinue(amount: number) {
    setStartingRegister(true);
    const ok = await startRegister(amount);
    setStartingRegister(false);
    if (!ok) return;
    setAskRegister(false);
    setRegisterDraft("");
    await submit(true);
  }

  async function submit(registerChecked = false) {
    if (saving) return;
    if (payment === "cuenta" && !clientName.trim()) return pointAt("client");
    if (lines.length === 0) return pointAt("product");
    if (!registerChecked && register && !register.openingSet) {
      setAskRegister(true);
      return;
    }
    setError("");
    // 20/11/2026: ultima pregunta antes de guardar: costo de envio (por defecto
    // sin envio) y cuantos tickets. Recien ahi se guarda e imprime.
    // Modo simple (17/12/2026): "Ingresar pedido" guarda e imprime ticket + comanda de una, sin preguntar
    // (siempre 2 copias). Si es delivery (hay direccion), antes pregunta el costo de envio (22/12/2026).
    if (SIMPLE_MODE) setDefaultCopies(2);
    if (SIMPLE_MODE && !address.trim()) {
      await finalize();
      return;
    }
    setShipping(0);
    setCopies(getDefaultCopies());
    setFinalizing(true);
  }

  // Cruji no usa descuento ni costo de envio (10/12/2026). El recargo POS sigue.
  const productsSubtotal = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const surcharge = payment === "tarjeta" ? surchargeLine(productsSubtotal, card) : null;

  async function finalize() {
    if (saving) return;
    setSaving(true);
    // Envio: solo delivery y solo si no es $0. Va como renglon aparte (el ticket lo muestra arriba del total).
    const shippingValue = address.trim() ? shipping : 0;
    const extraLines = [
      ...(surcharge && surcharge.price > 0 ? [surcharge] : []),
      ...(shippingValue > 0 ? [{ productId: SHIPPING_PRODUCT_ID, name: "Costo de envío", price: shippingValue, qty: 1, extras: [], removed: [] }] : [])
    ];
    const order = await createOrder({
      channel: "mostrador",
      // Con direccion va por delivery; sin direccion, retira en el local.
      kind: address.trim() ? "delivery" : "retiro",
      // Costo de envio (20/11/2026): va como un renglon mas (sin costo, todo ganancia).
      // Recargo de tarjeta (02/12/2026): otro renglon, despues de los productos.
      lines: [...lines, ...extraLines],
      note,
      clientName: clientName.trim(),
      phone,
      address: address.trim(),
      payment,
      clientId: null // se vincula por nombre; si no existe, se crea en cuenta corriente
    });
    setSaving(false);
    // Si no se pudo guardar, el formulario queda como estaba para reintentar.
    if (!order) return;
    setFinalizing(false);
    setShipping(0);
    if (!SIMPLE_MODE) setDefaultCopies(copies);
    // Sin impresion (PRINTING_ENABLED=false): solo guarda y pasa a la lista de pedidos.
    if (PRINTING_ENABLED) setCreated(order);
    setLines([]);
    setNote("");
    setClientName("");
    setPhone("");
    setAddress("");
    setCounter(false);
    setMissing("");
    setPayment("efectivo");
    setCard("sin");
    if (!PRINTING_ENABLED) onCreated();
  }

  function closeTicket() {
    setCreated(null);
    onCreated();
  }

  // Enter = aceptar (19/12/2026, pedido explicito): ingresa el pedido sin bajar hasta el boton.
  // Pide al menos un producto y la direccion (o "Mostrador"), para no cargar uno sin querer.
  // Con la ventana de un producto abierta, Enter lo agrega. Shift+Enter en la nota = renglon nuevo.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      const target = event.target as HTMLElement;
      // El aviso de pedidos en pausa y el boton "En pausa" manejan su propio Enter.
      if (target.closest?.(".paused-pop, .pause-btn")) return;
      // La nota de un renglon tiene su propio Enter; las listas tambien.
      if (target.classList?.contains("cart-note-input") || target.tagName === "SELECT") return;
      const modal = document.querySelector(".modal-backdrop");
      if (modal) {
        const accept = modal.querySelector<HTMLButtonElement>("[data-enter-accept]");
        if (accept) {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) accept.click();
        } else if (!modal.contains(target)) {
          event.preventDefault(); // que no vuelva a tocar el boton que quedo atras
        }
        return;
      }
      event.preventDefault();
      if (event.repeat || saving) return;
      if (!address.trim() && !counter) return pointAt("address");
      void submit();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <section className="new-order">
      <h2>Nuevo pedido</h2>

      <div className="form">
        <div className="client-row">
          {/* 18/11/2026: sin sugerencias ni nada precargado. Los clientes guardados
              se eligen solo en la lista de cuenta corriente (abajo). */}
          <input data-field="client" className={missingClient ? "field-missing" : undefined} placeholder="Nuevo cliente" autoComplete="off" value={clientName} onChange={(event) => setClientName(event.target.value)} />
          <input data-field="address" className={missingAddress ? "field-missing" : undefined} placeholder="Dirección" autoComplete="off" value={address} onChange={(event) => setAddress(event.target.value)} />
        </div>

        {missingClient && <p className="field-alert" role="alert">⚠ Falta el nombre del cliente (es cuenta corriente)</p>}
        {missingAddress && <p className="field-alert" role="alert">⚠ Falta la dirección, o tocá Mostrador</p>}
        <button
          type="button"
          className={counter && !address.trim() ? "counter-button on" : missingAddress ? "counter-button missing" : "counter-button"}
          aria-pressed={counter && !address.trim()}
          onClick={() => {
            setCounter(!(counter && !address.trim()));
            setAddress("");
          }}
        >
          {counter && !address.trim() ? "✓ Mostrador" : "Mostrador"}
        </button>

        <div className="seg">
          {((ACCOUNTS_ENABLED ? ["efectivo", "tarjeta", "transferencia", "cuenta"] : ["efectivo", "tarjeta", "transferencia"]) as Payment[]).map((value) => (
            <button key={value} type="button" className={payment === value ? "on" : ""} onClick={() => setPayment(value)}>
              {value === "efectivo" ? "Efectivo" : value === "tarjeta" ? "POS" : value === "transferencia" ? "Transferencia" : "Cuenta corriente"}
            </button>
          ))}
        </div>
        {/* 18/12/2026 (pedido explicito): POS sin recargo; se saco la eleccion 0% / Debito +7% / Credito +15%. */}
        {/* Cuenta corriente (18/11/2026): en el renglon de abajo, una lista a lo
            ancho con los clientes de cuenta corriente, solo para elegir uno. */}
        {payment === "cuenta" && (
          <select
            className="client-select"
            value={clients.some((client) => client.name === clientName) ? clientName : ""}
            onChange={(event) => {
              const match = clients.find((client) => client.name === event.target.value);
              if (!match) return;
              setClientName(match.name);
              setPhone(match.phone);
              setAddress(match.address ?? "");
            }}
          >
            <option value="" disabled>
              Elegí el cliente al que se le anota
            </option>
            {clients.map((client) => (
              <option key={client.id} value={client.name}>
                {client.name}
              </option>
            ))}
          </select>
        )}
        {payment === "cuenta" && (
          <p className="hint">
            Se anota en la cuenta corriente de {clientName.trim() || "…"}
            {clientName.trim() && !clients.some((client) => client.name.toLowerCase() === clientName.trim().toLowerCase()) ? " (cliente nuevo, se crea solo)" : ""}.
          </p>
        )}
      </div>

      {missingProduct && <p className="field-alert" role="alert">⚠ Falta elegir un producto</p>}
      <div className={missingProduct ? "picker-missing" : undefined}>
        <ProductPicker lines={lines} onChange={setLines} />
      </div>
      <textarea className="note-input" placeholder="Nota para cocina" value={note} onChange={(event) => setNote(event.target.value)} />
      {error && <p className="error">{error}</p>}
      {pauseNotice && <p className="hint ok">{pauseNotice}</p>}
      <div className="order-actions">
        <button type="button" className="btn pause-btn" onClick={handlePause} disabled={saving || !hasDraft}>
          ⏸ En pausa
        </button>
        <button type="button" className="btn primary wide" onClick={() => void submit()} disabled={saving}>
          {saving ? "Guardando…" : "Ingresar pedido"}
        </button>
      </div>

      {/* El pedido ya esta guardado: se elige 1 o 2 tickets y se imprime (19/11/2026). */}
      {askRegister && (
        <div className="modal-backdrop" onClick={() => setAskRegister(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Falta iniciar la caja</h2>
            <p className="hint">¿Con cuánta plata se abre la caja? El pedido se guarda enseguida.</p>
            <input
              className="stat-input"
              autoFocus
              placeholder="Monto (ej: 2000)"
              inputMode="numeric"
              autoComplete="off"
              value={registerDraft}
              onChange={(event) => setRegisterDraft(event.target.value.replace(/[^\d]/g, ""))}
              onKeyDown={(event) => {
                if (event.key === "Enter" && Number(registerDraft) > 0) void startAndContinue(Number(registerDraft));
              }}
            />
            <div className="modal-actions">
              <button type="button" className="btn primary" disabled={startingRegister || !(Number(registerDraft) > 0)} onClick={() => void startAndContinue(Number(registerDraft))}>
                {startingRegister ? "Guardando…" : "Iniciar caja"}
              </button>
              <button type="button" className="btn" disabled={startingRegister} onClick={() => void startAndContinue(0)}>
                Seguir sin caja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ultima pregunta (20/11/2026): envio y tickets; recien ahi se guarda. 22/12/2026: el envio (0, 30 o 60) se pregunta en delivery. */}
      {finalizing && (
        <div className="modal-backdrop" onClick={() => !saving && setFinalizing(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>{address.trim() ? "Costo de envío" : "Terminar pedido"}</h2>
            {address.trim() && (
              <>
                <p className="hint">🛵 ¿Cuánto se le cobra de envío? Es para el delivery.</p>
                <div className="seg">
                  {SHIPPING_CHOICES.map((value) => (
                    <button key={value} type="button" className={shipping === value ? "on" : ""} onClick={() => setShipping(value)} disabled={saving}>
                      {value === 0 ? "Sin envío" : "$ " + value}
                    </button>
                  ))}
                </div>
              </>
            )}
            {PRINTING_ENABLED && !SIMPLE_MODE && (
              <>
                <p className="hint">🖨 ¿Cuántos tickets?</p>
                <div className="seg">
                  {([1, 2] as Copies[]).map((value) => (
                    <button key={value} type="button" className={copies === value ? "on" : ""} onClick={() => setCopies(value)} disabled={saving}>
                      {value === 1 ? "1 ticket (cliente)" : "2 tickets (+ comanda)"}
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="finalize-total">
              Total <b>$ {Math.round(productsSubtotal + (surcharge?.price ?? 0) + (address.trim() ? shipping : 0)).toLocaleString("es-UY")}</b>
            </p>
            <div className="modal-actions">
              <button type="button" className="btn primary" data-enter-accept disabled={saving} onClick={() => void finalize()}>
                {saving ? "Guardando…" : SIMPLE_MODE ? "Aceptar" : PRINTING_ENABLED ? "Guardar e imprimir" : "Guardar"}
              </button>
              <button type="button" className="btn" disabled={saving} onClick={() => setFinalizing(false)}>
                Volver
              </button>
            </div>
          </div>
        </div>
      )}

      {created && <PrintModal order={created} autoPrint onClose={closeTicket} />}
    </section>
  );
}

import { useState } from "react";
import { PRINTING_ENABLED } from "../cruji.features";
import { addClient, fetchClientOrders, registerPayment, useCruji, useServerData } from "../cruji.store";
import { dateOf, money, timeOf } from "../cruji.format";
import { printAccountStatement, printPaymentReceipt } from "../cruji.print";
import { showNotice } from "../../../shared/state/dialog";
import { pendingMoves } from "../cruji.account";

// Dia y hora en lenguaje de mostrador: "Lunes 08/12 · 17:05".
function whenOf(iso: string) {
  const day = new Date(iso).toLocaleDateString("es-UY", { weekday: "long" });
  return day.charAt(0).toUpperCase() + day.slice(1) + " " + dateOf(iso) + " · " + timeOf(iso);
}

// Como en Joker: izquierda para agregar clientes, al medio la lista y a la
// derecha el detalle del cliente elegido.
export function CuentaCorrienteScreen() {
  const { clients } = useCruji();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");
  // Pagar (18/12/2026): primero se toca "Pagar" y recien ahi se pone el monto.
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [payError, setPayError] = useState("");

  const totalDebt = clients.reduce((sum, client) => sum + client.balance, 0);
  const filtered = clients.filter((client) => client.name.toLowerCase().includes(search.trim().toLowerCase()));
  const selected = clients.find((client) => client.id === selectedId) ?? null;
  // 18/12/2026: los pedidos del cliente se piden al servidor al elegirlo (todos, no solo los de hoy).
  const { data: clientOrders } = useServerData(selected ? "cliente-" + selected.id : null, () => fetchClientOrders(selected!.id));
  const orders = clientOrders ?? [];
  // Solo lo pendiente (desde que quedo al dia por ultima vez), lo mas nuevo arriba (ver cruji.account.ts).
  const movements = selected && clientOrders ? pendingMoves(selected.id, orders, selected.payments).reverse() : [];

  function submitClient() {
    const name = newName.trim();
    if (!name) return;
    addClient(name, newPhone.trim(), newAddress.trim());
    setNewName("");
    setNewPhone("");
    setNewAddress("");
  }

  const [printing, setPrinting] = useState(false);
  const [printMsg, setPrintMsg] = useState("");

  async function reprint() {
    if (!selected) return;
    setPrinting(true);
    setPrintMsg("");
    try {
      const printer = await printAccountStatement(selected, orders);
      setPrintMsg("✓ Impreso en \"" + printer + "\".");
    } catch (err) {
      setPrintMsg(err instanceof Error ? err.message : "No se pudo imprimir.");
    } finally {
      setPrinting(false);
    }
  }

  function openPay() {
    if (!selected) return;
    setAmount(String(Math.round(selected.balance)));
    setPayError("");
    setPaying(true);
  }

  const [savingPay, setSavingPay] = useState(false);

  // Pago (18/12/2026): se guarda y, SOLO si el servidor lo confirmo, sale el comprobante con el logo
  // (lo que debia, lo que pago y como quedo).
  async function pay() {
    const value = Number(amount);
    if (!selected || savingPay) return;
    if (!value || value <= 0) return setPayError("Poné cuánto pagó.");
    if (value > selected.balance + 0.005) return setPayError("No puede pagar más de lo que debe (" + money(selected.balance) + ").");
    const receipt = {
      clientName: selected.name,
      at: Date.now(),
      moves: pendingMoves(selected.id, orders, selected.payments),
      debtBefore: selected.balance,
      paid: value,
      balanceAfter: Math.max(0, selected.balance - value)
    };
    setSavingPay(true);
    const ok = await registerPayment(selected.id, value);
    setSavingPay(false);
    if (!ok) return;
    setPaying(false);
    setAmount("");
    if (PRINTING_ENABLED) {
      printPaymentReceipt(receipt).catch((error) => void showNotice((error instanceof Error ? error.message : "No se pudo imprimir.") + " El pago quedó guardado."));
    }
  }

  return (
    <section>
      <h2>Cuenta corriente</h2>
      <div className="cc-layout">
        <aside className="cc-col">
          <div className="card">
            <h3>Agregar cliente</h3>
            <div className="form">
              <input placeholder="Nombre" value={newName} onChange={(event) => setNewName(event.target.value)} />
              <input placeholder="Dirección" value={newAddress} onChange={(event) => setNewAddress(event.target.value)} />
              <button type="button" className="btn primary" onClick={submitClient} disabled={!newName.trim()}>
                + Agregar
              </button>
            </div>
          </div>
          <div className="stat">
            <span>Total que te deben</span>
            <b>{money(totalDebt)}</b>
            <small>{clients.length} clientes</small>
          </div>
        </aside>

        <div className="cc-col">
          <input placeholder="🔎 Buscar cliente…" value={search} onChange={(event) => setSearch(event.target.value)} />
          <div className="cc-list">
            {filtered.map((client) => (
              <button key={client.id} type="button" className={client.id === selectedId ? "cc-item on" : "cc-item"} onClick={() => {
                  setSelectedId(client.id);
                  setPrintMsg("");
                }}>
                <span>
                  <strong>{client.name}</strong>
                  {client.address ? <small>{client.address}</small> : null}
                </span>
                <b className={client.balance > 0 ? "debt" : "ok"}>{client.balance > 0 ? money(client.balance) : "Al día"}</b>
              </button>
            ))}
            {filtered.length === 0 && <p className="empty">No hay clientes con ese nombre.</p>}
          </div>
        </div>

        <div className="cc-col">
          {!selected ? (
            <div className="card empty">Tocá un cliente para ver su detalle.</div>
          ) : (
            <div className="card cc-detail">
              <div className="cc-head">
                <h3>{selected.name}</h3>
                <b className={selected.balance > 0 ? "debt cc-balance" : "ok cc-balance"}>{selected.balance > 0 ? money(selected.balance) : "Al día"}</b>
                {selected.balance > 0 && <span className="hint">es lo que debe</span>}
              </div>

              <div className="cc-moves">
                {!clientOrders && <p className="hint">Cargando…</p>}
                {clientOrders && movements.length === 0 && <p className="hint">{selected.balance > 0 ? "Sin movimientos." : "Está al día. No debe nada."}</p>}
                {movements.map((move) =>
                  move.kind === "pedido" ? (
                    <div key={move.order.id} className="cc-row cc-order">
                      <div className="cc-order-head">
                        <span>
                          {whenOf(move.date)}
                        </span>
                        <b className="debt">{money(move.amount)}</b>
                      </div>
                      <p className="cc-lines">{move.order.lines.map((line) => line.qty + " × " + line.name).join(" · ")}</p>
                    </div>
                  ) : (
                    <div key={move.date} className="cc-row">
                      <button type="button" disabled>
                        <span>
                          Pago <small>{whenOf(move.date)}</small>
                        </span>
                        <b className="ok">− {money(move.amount)}</b>
                      </button>
                    </div>
                  )
                )}
              </div>

              {selected.balance > 0 && (
                <button type="button" className="btn primary wide" onClick={openPay}>
                  💵 Pagar
                </button>
              )}
              {paying && (
                <div className="modal-backdrop" onClick={() => setPaying(false)}>
                  <div className="modal" onClick={(event) => event.stopPropagation()}>
                    <h2>Pago de {selected.name}</h2>
                    <p className="hint">Debe {money(selected.balance)}. ¿Cuánto paga?</p>
                    <input
                      autoFocus
                      inputMode="numeric"
                      value={amount}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => {
                        setAmount(event.target.value.replace(/[^\d]/g, ""));
                        setPayError("");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void pay();
                      }}
                    />
                    {payError && <p className="error">{payError}</p>}
                    <div className="modal-actions">
                      <button type="button" className="btn primary" disabled={savingPay} onClick={() => void pay()}>
                        {savingPay ? "Guardando…" : "Confirmar pago"}
                      </button>
                      <button type="button" className="btn" onClick={() => setPaying(false)}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {/* 19/11/2026: imprime el estado de cuenta (lo que debe y sus movimientos). */}
              {PRINTING_ENABLED && (
                <button type="button" className="btn" disabled={printing || !clientOrders} onClick={() => void reprint()}>
                  {printing ? "Imprimiendo…" : "🖨 Reimprimir ticket"}
                </button>
              )}
              {printMsg && <p className={printMsg.startsWith("✓") ? "hint ok" : "error"}>{printMsg}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

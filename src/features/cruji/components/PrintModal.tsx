import { useEffect, useRef, useState } from "react";
import { printOrder, setDefaultCopies, type PrintResult } from "../cruji.print";
import type { Order } from "../cruji.types";
import { ComandaPreview, TicketClientePreview } from "./TicketPreviews";

type Props = {
  order: Order;
  // true: imprime apenas se abre (al ingresar un pedido). false: se toca Imprimir (reimprimir desde Pedidos).
  // 18/12/2026 (pedido explicito): ya no se elige 1 o 2 tickets; siempre sale el ticket del cliente y la comanda.
  autoPrint: boolean;
  onClose: () => void;
};

// Ventana de impresion (18/11/2026). El pedido YA esta guardado cuando se abre:
// si la impresora falla, se avisa y se puede reintentar o reimprimir despues.
export function PrintModal({ order, autoPrint, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PrintResult | null>(null);
  const [error, setError] = useState("");
  const started = useRef(false);

  async function run() {
    setBusy(true);
    setError("");
    setResult(null);
    setDefaultCopies(2);
    try {
      setResult(await printOrder(order, 2));
      // 19/11/2026: si imprimio bien, la ventana se cierra sola (no queda para reimprimir).
      onClose();
      return;
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo imprimir.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (autoPrint && !started.current) {
      started.current = true;
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal print-modal" onClick={(event) => event.stopPropagation()}>
        <h2>Pedido #{order.number}</h2>
        <p className="hint ok">✓ Pedido guardado.</p>

        {busy && <p className="hint">Imprimiendo ticket y comanda…</p>}

        {error && (
          <div className="print-error">
            <b>No se pudo imprimir.</b>
            <span>{error}</span>
            <span>El pedido #{order.number} quedó guardado igual. Podés reintentar ahora o reimprimirlo después desde Pedidos.</span>
          </div>
        )}

        {result && (
          <div className="print-ok">
            {result.mode === "simulado" ? (
              <b>Impresión simulada: estos {result.tickets.length === 1 ? "es el ticket" : "son los tickets"} que salen.</b>
            ) : (
              <b>
                ✓ Impreso en "{result.printer}": {result.tickets.length === 1 ? "ticket del cliente" : "ticket del cliente y comanda"}.
              </b>
            )}
          </div>
        )}

        {result?.mode === "simulado" && (
          <div className="papers">
            <TicketClientePreview order={order} />
            {result.tickets.includes("comanda") && <ComandaPreview order={order} />}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run()}>
            {result || error ? "Imprimir de nuevo" : "Imprimir"}
          </button>
          <button type="button" className="btn" data-enter-accept={result ? true : undefined} onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

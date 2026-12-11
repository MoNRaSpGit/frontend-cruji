import type { CrujiPlan } from "../cruji.plan";

// "Plan" (11/12/2026): al tocar un plan cambian al instante las pestañas que se ven.
export function PlanModal({ plan, onPick, onClose }: { plan: CrujiPlan; onPick: (plan: CrujiPlan) => void; onClose: () => void }) {
  const options: { id: CrujiPlan; title: string; text: string }[] = [
    { id: 1, title: "Plan 1", text: "Nuevo pedido, Pedidos, Cuenta corriente y Productos." },
    { id: 2, title: "Plan 2", text: "Todo: además Deliveries, Cuenta corriente, Stock y Mes." }
  ];
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="plan-modal-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="plan-modal-title">Plan</h2>
        <p className="hint">Elegí qué pestañas se ven. Se guarda en este equipo.</p>
        <div className="extras">
          {options.map((item) => (
            <button key={item.id} type="button" className={item.id === plan ? "extra on" : "extra"} aria-pressed={item.id === plan} onClick={() => onPick(item.id)}>
              <span>
                <b>{item.id === plan ? "✓ " : ""}{item.title}</b>
                <br />
                <small className="hint">{item.text}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn primary" onClick={onClose}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { money } from "../cruji.format";
import { PROFIT_LOCK_ENABLED } from "../cruji.features";

// Ganancia con candado (17/12/2026): oculta hasta que se hace doble clic y se pone la clave.
// Vuelve a ocultarse al salir de Pedidos o recargar. Es un candado "de mostrador" (la clave
// esta en el codigo del frontend): sirve para que no la vea quien esta al lado, no para seguridad real.
const PROFIT_PASSWORD = "1234";

export function ProfitStat({ profit }: { profit: number }) {
  const [unlocked, setUnlocked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState("");
  const [wrong, setWrong] = useState(false);

  function submit() {
    if (draft === PROFIT_PASSWORD) {
      setUnlocked(true);
      setAsking(false);
      setWrong(false);
    } else {
      setWrong(true);
    }
    setDraft("");
  }

  if (!PROFIT_LOCK_ENABLED) {
    return (
      <div className="stat">
        <span>Ganancia</span>
        <b className="ok">{money(profit)}</b>
        <small>según lo que gana cada producto</small>
      </div>
    );
  }

  if (unlocked) {
    return (
      <div className="stat" onDoubleClick={() => setUnlocked(false)} title="Doble clic para ocultar">
        <span>Ganancia</span>
        <b className="ok">{money(profit)}</b>
        <small>doble clic para ocultar</small>
      </div>
    );
  }

  return (
    <div className="stat" onDoubleClick={() => setAsking(true)}>
      <span>Ganancia</span>
      {asking ? (
        <input
          className="stat-input"
          type="password"
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          placeholder="Clave"
          value={draft}
          onChange={(event) => { setDraft(event.target.value); setWrong(false); }}
          onBlur={() => { if (!draft) setAsking(false); }}
          onKeyDown={(event) => {
            if (event.key === "Enter") submit();
            if (event.key === "Escape") { setAsking(false); setDraft(""); }
          }}
        />
      ) : (
        <b>••••</b>
      )}
      <small>{wrong ? "Clave incorrecta" : asking ? "Escribí la clave y Enter" : "doble clic para ver"}</small>
    </div>
  );
}

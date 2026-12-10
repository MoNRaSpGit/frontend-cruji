import { CRUJI_THEMES, type CrujiTheme } from "../cruji.theme";

// "Color" (10/12/2026): al tocar un estilo se ve al instante y queda guardado en este equipo.
export function ThemeModal({ theme, onPick, onClose }: { theme: CrujiTheme; onPick: (theme: CrujiTheme) => void; onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="theme-modal-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="theme-modal-title">Color</h2>
        <p className="hint">Elegí los colores de la app. Se guarda en este equipo.</p>
        <div className="theme-grid">
          {CRUJI_THEMES.map((item) => (
            <button key={item.id} type="button" className={item.id === theme ? "theme-card theme-card-active" : "theme-card"} aria-pressed={item.id === theme} onClick={() => onPick(item.id)}>
              <span className="theme-swatch" style={{ background: item.bg }}>
                <i style={{ background: item.dots[0] }} />
                <i style={{ background: item.dots[1] }} />
              </span>
              {item.id === theme ? "✓ " : ""}
              {item.label}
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

import { useEffect, useRef, useState } from "react";

// Menu del usuario (10/12/2026): icono de persona arriba a la derecha; al tocarlo
// se abre con Impresora, Color y Cerrar sesion (antes eran botones sueltos).
import { PRINTING_ENABLED } from "../cruji.features";

export function UserMenu({ username, onPrinter, onColor, onPlan, onLogout }: { username: string; onPrinter: () => void; onColor: () => void; onPlan: () => void; onLogout?: () => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function pick(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div className="user-menu" ref={rootRef}>
      <button type="button" className="user-menu-button" aria-haspopup="menu" aria-expanded={open} aria-label="Menú del usuario" onClick={() => setOpen((current) => !current)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
        </svg>
      </button>
      {open ? (
        <div className="user-menu-panel" role="menu">
          <span className="user-menu-name">{username}</span>
          {PRINTING_ENABLED && (
            <button type="button" role="menuitem" onClick={() => pick(onPrinter)}>
              🖨 Impresora
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => pick(onPlan)}>
            📦 Plan
          </button>
          <button type="button" role="menuitem" onClick={() => pick(onColor)}>
            🎨 Color
          </button>
          {onLogout ? (
            <button type="button" role="menuitem" className="user-menu-danger" onClick={() => pick(onLogout)}>
              ↩ Cerrar sesión
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

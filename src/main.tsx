import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./styles/global.css";
import { applyTheme, getSavedTheme } from "./features/cruji/cruji.theme";

// Color elegido en este equipo (menu del usuario > Color), antes de dibujar para que no parpadee.
applyTheme(getSavedTheme());

// PWA solo en produccion (mismo criterio que los otros proyectos).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

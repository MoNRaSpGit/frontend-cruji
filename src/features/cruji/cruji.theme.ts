// Colores de la app (10/12/2026): se eligen desde el menu del usuario > Color y se
// guardan en este equipo (localStorage). Solo cambian colores y fondo: las
// variables de cada estilo estan en global.css (:root[data-theme="..."]).
export type CrujiTheme = "agua" | "rojo" | "dorado" | "azul" | "violeta" | "naranja" | "rosa" | "claro";

export const CRUJI_THEMES: { id: CrujiTheme; label: string; bg: string; dots: [string, string]; browser: string }[] = [
  { id: "agua", label: "Verde agua", bg: "#0b1413", dots: ["#4ad9bf", "#6ae0db"], browser: "#0b1413" },
  { id: "rojo", label: "Rojo Cruji", bg: "#150a0a", dots: ["#ef4444", "#f87171"], browser: "#150a0a" },
  { id: "dorado", label: "Negro y dorado", bg: "#0d0c0a", dots: ["#c99a3b", "#f0c96a"], browser: "#0d0c0a" },
  { id: "azul", label: "Azul noche", bg: "#0a1020", dots: ["#4f8cff", "#7db0ff"], browser: "#0a1020" },
  { id: "violeta", label: "Violeta", bg: "#110d1c", dots: ["#a78bfa", "#c4b5fd"], browser: "#110d1c" },
  { id: "naranja", label: "Naranja", bg: "#140d07", dots: ["#f59e0b", "#fbbf24"], browser: "#140d07" },
  { id: "rosa", label: "Rosa", bg: "#180b12", dots: ["#ec4899", "#f472b6"], browser: "#180b12" },
  { id: "claro", label: "Claro", bg: "#f3f7f7", dots: ["#0f9d8a", "#0b7c6d"], browser: "#f3f7f7" }
];

const THEME_KEY = "cruji.theme";

export function toCrujiTheme(value: string | null | undefined): CrujiTheme {
  return CRUJI_THEMES.some((theme) => theme.id === value) ? (value as CrujiTheme) : "agua";
}

export function getSavedTheme(): CrujiTheme {
  try {
    return toCrujiTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "agua";
  }
}

// Aplica el estilo al instante (data-theme en <html>) y pinta la barra del navegador/PWA.
export function applyTheme(theme: CrujiTheme, save = false) {
  const root = document.documentElement;
  if (theme === "agua") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  const browser = CRUJI_THEMES.find((item) => item.id === theme)?.browser;
  if (meta && browser) meta.setAttribute("content", browser);
  if (save) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Sin storage no pasa nada: se vuelve a elegir la proxima vez.
    }
  }
}

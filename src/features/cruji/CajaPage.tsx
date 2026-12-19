import { useState } from "react";
import { IncomingOrders } from "./components/IncomingOrderModal";
import { UserMenu } from "./components/UserMenu";
import { PlanModal } from "./components/PlanModal";
import { getSavedPlan, PLAN1_TABS, savePlan, type CrujiPlan } from "./cruji.plan";
import { ThemeModal } from "./components/ThemeModal";
import { applyTheme, getSavedTheme, type CrujiTheme } from "./cruji.theme";
import { CuentaCorrienteScreen } from "./screens/CuentaCorrienteScreen";
import { MesScreen } from "./screens/MesScreen";
import { NuevoPedidoScreen } from "./screens/NuevoPedidoScreen";
import { DeliveriesScreen } from "./screens/DeliveriesScreen";
import { PedidosScreen } from "./screens/PedidosScreen";
import { ProductosScreen } from "./screens/ProductosScreen";
import { StockScreen } from "./screens/StockScreen";
import { SyncBadge } from "./components/SyncBadge";
import { PrinterSettings } from "./components/PrinterSettings";
import { trackActivity } from "../../shared/state/activityLog";
import { useCruji } from "./cruji.store";
import { requestResume, usePausedOrders } from "./cruji.paused";
import { PausedOrdersPopup } from "./components/PausedOrdersPopup";
import { ACCOUNTS_ENABLED, DELIVERY_ENABLED, SIMPLE_MODE } from "./cruji.features";

type Tab = "pedidos" | "nuevo" | "deliveries" | "cuenta" | "productos" | "stock" | "mes";

const ALL_TABS: { id: Tab; icon: string; label: string }[] = [
  { id: "nuevo", icon: "➕", label: "Nuevo pedido" },
  { id: "pedidos", icon: "📋", label: "Pedidos" },
  { id: "deliveries", icon: "🛵", label: "Deliveries" },
  { id: "cuenta", icon: "📒", label: "Cuenta corriente" },
  { id: "productos", icon: "🍔", label: "Productos" },
  { id: "stock", icon: "🥤", label: "Stock" },
  { id: "mes", icon: "📈", label: "Mes" }
];
// Cuenta corriente oculta mientras ACCOUNTS_ENABLED sea false (ver cruji.features.ts).
const TABS = ALL_TABS.filter((item) => item.id !== "cuenta" || ACCOUNTS_ENABLED);

// Rol "Caja / Mostrador": ve todo, como administrador.
export function CajaPage({ onLogout }: { onLogout?: () => void }) {
  const { orders } = useCruji();
  const [tab, setTab] = useState<Tab>("nuevo");
  const [showPrinter, setShowPrinter] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const [plan, setPlan] = useState<CrujiPlan>(getSavedPlan);
  const [theme, setTheme] = useState<CrujiTheme>(getSavedTheme);

  function pickTheme(next: CrujiTheme) {
    setTheme(next);
    applyTheme(next, true);
  }

  // Plan 1: solo Nuevo pedido, Pedidos y Productos. Plan 2: todo.
  // Modo simple: solo Nuevo pedido y Pedidos (cruji.features.ts).
  const tabs = SIMPLE_MODE ? TABS.filter((item) => item.id === "nuevo" || item.id === "pedidos" || (DELIVERY_ENABLED && (item.id === "deliveries" || item.id === "mes")) || (ACCOUNTS_ENABLED && item.id === "cuenta")) : plan === 1 ? TABS.filter((item) => PLAN1_TABS.includes(item.id)) : TABS;

  function pickPlan(next: CrujiPlan) {
    setPlan(next);
    savePlan(next);
    if (next === 1 && !PLAN1_TABS.includes(tab)) setTab("nuevo");
  }

  function openTab(next: Tab) {
    setTab(next);
    trackActivity("seccion", "Abrió " + (TABS.find((item) => item.id === next)?.label ?? next));
  }

  // Pedidos en pausa (19/12/2026): se ven en el menu aunque este en otra pestaña.
  const paused = usePausedOrders();
  const incoming = orders.filter((order) => order.status === "por_aceptar");

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          {/* 19/11/2026: logo y nombre de Cruji. */}
          <img className="brand-logo" src={import.meta.env.BASE_URL + "app-logo.png"} alt="Cruji Pollo" />
          <div>
            <h1>Cruji Pollo</h1>
            <p>Caja · Mostrador</p>
          </div>
        </div>
        <div className="row">
          <SyncBadge />
          <UserMenu username="Cruji Pollo" onPrinter={() => setShowPrinter(true)} onPlan={() => setShowPlan(true)} onColor={() => setShowColors(true)} onLogout={onLogout} />
        </div>
      </header>



      <div className="caja-body">
        <div className="caja-main">
          {tab === "pedidos" && <PedidosScreen />}
          {tab === "deliveries" && (plan === 2 || SIMPLE_MODE) && <DeliveriesScreen />}
          {tab === "nuevo" && <NuevoPedidoScreen onCreated={() => setTab("pedidos")} />}
          {ACCOUNTS_ENABLED && tab === "cuenta" && <CuentaCorrienteScreen />}
          {tab === "productos" && <ProductosScreen />}
          {tab === "stock" && <StockScreen />}
          {tab === "mes" && (plan === 2 || SIMPLE_MODE) && <MesScreen />}
        </div>
        <nav className="sidebar">
          {tabs.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? "on" : ""} onClick={() => openTab(item.id)}>
              <span className="side-icon">{item.icon}</span>
              <span className="side-label">{item.label}</span>
              {item.id === "pedidos" && incoming.length > 0 && <span className="dot">{incoming.length}</span>}
              {item.id === "nuevo" && paused.length > 0 && <span className="dot dot-paused">⏸ {paused.length}</span>}
            </button>
          ))}
        </nav>
      </div>

      <IncomingOrders orders={incoming} />
      <PausedOrdersPopup
        onResume={(id) => {
          requestResume(id);
          setTab("nuevo");
        }}
      />
      {showPrinter && <PrinterSettings onClose={() => setShowPrinter(false)} />}
      {showPlan && <PlanModal plan={plan} onPick={pickPlan} onClose={() => setShowPlan(false)} />}
      {showColors && <ThemeModal theme={theme} onPick={pickTheme} onClose={() => setShowColors(false)} />}
    </div>
  );
}

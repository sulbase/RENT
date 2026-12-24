import { useEffect, useState } from "react";
import {
  BarChart3,
  Building2,
  ClipboardList,
  DollarSign,
  Home,
  LogOut,
  Mail,
  Menu,
  Settings,
  Truck,
  Users,
  Wrench,
  X,
} from "lucide-react";

export type AdminNavId =
  | "dashboard"
  | "properties"
  | "tenants"
  | "leases"
  | "rent"
  | "reports"
  | "maintenance"
  | "messages"
  | "vendors"
  | "settings";

const ITEMS: { id: AdminNavId; label: string; icon: typeof Home }[] = [
  { id: "dashboard", label: "Panel", icon: Home },
  { id: "properties", label: "Propiedades", icon: Building2 },
  { id: "tenants", label: "Inquilinos", icon: Users },
  { id: "leases", label: "Contratos", icon: ClipboardList },
  { id: "rent", label: "Rentas", icon: DollarSign },
  { id: "reports", label: "Reportes", icon: BarChart3 },
  { id: "maintenance", label: "Mantenimiento", icon: Wrench },
  { id: "messages", label: "Correo", icon: Mail },
  { id: "vendors", label: "Proveedores", icon: Truck },
  { id: "settings", label: "Ajustes", icon: Settings },
];

const PATHS: Record<AdminNavId, string> = {
  dashboard: "/dashboard",
  properties: "/properties",
  tenants: "/tenants",
  leases: "/leases",
  rent: "/rent",
  reports: "/reports",
  maintenance: "/maintenance",
  messages: "/messages",
  vendors: "/vendors",
  settings: "/settings",
};

export function adminNavPath(id: AdminNavId): string {
  return PATHS[id];
}

export function AdminNav({
  active,
  organizationName,
  mailUnread = false,
  onNavigate,
  onSignOut,
}: {
  active: string;
  organizationName: string | null;
  mailUnread?: boolean;
  onNavigate: (id: AdminNavId) => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function select(id: AdminNavId) {
    setOpen(false);
    onNavigate(id);
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3 md:hidden">
        <button
          type="button"
          className="relative inline-flex size-9 items-center justify-center rounded-md text-foreground hover:bg-muted"
          aria-label={mailUnread ? "Abrir menú, hay mensajes sin leer" : "Abrir menú"}
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Menu className="size-5" aria-hidden />
          {mailUnread && (
            <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-500" aria-hidden />
          )}
        </button>
        <img src="/icon.svg" alt="" className="size-6 shrink-0" />
        <span className="text-sm font-semibold tracking-tight">RENT</span>
        {organizationName && (
          <span className="ml-auto max-w-[45%] truncate text-xs text-muted-foreground">
            {organizationName}
          </span>
        )}
      </header>

      <div
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 md:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!open}
        onClick={() => setOpen(false)}
      />

      <aside
        className={`cn-nav portal-nav admin-drawer fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col transition-transform duration-300 ease-out md:static md:z-auto md:translate-x-0 md:transition-none ${
          open ? "translate-x-0 shadow-2xl" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="portal-brand relative">
          <button
            type="button"
            className="absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
          <img src="/icon.svg" alt="" className="size-9" />
          <span className="text-sm font-semibold tracking-tight">RENT</span>
          {organizationName && (
            <p className="mt-1 w-full truncate text-center text-xs text-muted-foreground">
              {organizationName}
            </p>
          )}
        </div>
        <nav className="cn-nav-groups flex flex-1 flex-col gap-0.5 overflow-auto">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === active;
            return (
              <div key={item.id} className="cn-nav-item" data-active={isActive || undefined}>
                <button
                  type="button"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 bg-transparent text-left"
                  aria-current={isActive ? "page" : undefined}
                  aria-label={
                    item.id === "messages" && mailUnread ? "Correo, hay mensajes sin leer" : undefined
                  }
                  onClick={() => select(item.id)}
                >
                  <Icon className="size-4 shrink-0 opacity-70" aria-hidden />
                  <span className="cn-nav-label">{item.label}</span>
                  {item.id === "messages" && mailUnread && (
                    <span className="ml-auto size-2 shrink-0 rounded-full bg-red-500" aria-hidden />
                  )}
                </button>
              </div>
            );
          })}
        </nav>
        <div className="cn-nav-footer">
          <button
            type="button"
            className="cn-nav-item w-full text-left"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
          >
            <LogOut className="size-4 shrink-0 opacity-70" aria-hidden />
            <span className="cn-nav-label">Cerrar sesión</span>
          </button>
        </div>
      </aside>
    </>
  );
}

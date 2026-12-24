import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Home,
  Receipt,
} from "lucide-react";
import { useApp } from "@/context";
import { api } from "@/api";
import { cn, daysBetween, formatDate, formatMoney, toIsoDate } from "@/lib/utils";
import type { DashboardSummary } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageShell } from "@/components/page-shell";
import { priorityLabel, workStatusLabel } from "@/lib/labels";
import { getFormatPrefs } from "@/lib/format-prefs";

export function DashboardPage({ navigate }: { navigate: (to: string) => void }) {
  const { settings, setError } = useApp();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await api<DashboardSummary>("GET", "/api/dashboard/summary");
        if (!cancelled) setSummary(data);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [setError]);

  if (loading || !summary) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Cargando el panel…
      </div>
    );
  }

  return (
    <PageShell
      title="Panel"
      meta={`Resumen de ${new Date().toLocaleDateString(getFormatPrefs().language === "en" ? "en-US" : "es-MX", { month: "long", year: "numeric" })}`}
    >

        <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <KpiCard
            label="Cobrado este mes"
            value={formatMoney(summary.month_collected, settings.currency)}
            sub={deltaText(summary.month_collected, summary.prev_month_collected)}
            icon={<Receipt className="h-4 w-4" />}
            tone="positive"
          />
          <KpiCard
            label="Pendiente este mes"
            value={formatMoney(summary.month_outstanding, settings.currency)}
            sub={deltaText(summary.month_outstanding, summary.prev_month_outstanding)}
            icon={<ClipboardList className="h-4 w-4" />}
            tone={summary.month_outstanding > 0 ? "warn" : "default"}
          />
          <KpiCard
            label="Vencido"
            value={formatMoney(summary.overdue_total, settings.currency)}
            sub={summary.overdue_count ? `${summary.overdue_count} ${summary.overdue_count === 1 ? "cargo vencido" : "cargos vencidos"}` : "Sin atrasos"}
            icon={<CircleAlert className="h-4 w-4" />}
            tone={summary.overdue_total > 0 ? "danger" : "default"}
          />
          <KpiCard
            label="Ocupación"
            value={`${summary.occupancy_rate}%`}
            sub={`${summary.occupied} de ${summary.units} unidades`}
            icon={<Home className="h-4 w-4" />}
          />
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Generado vs. Cobrado</h2>
                <p className="text-xs text-muted-foreground">Últimos 6 meses</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-indigo-500" aria-hidden />
                  Generado
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-emerald-500" aria-hidden />
                  Cobrado
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/reports")}
                  className="ml-2 font-medium text-primary hover:underline"
                >
                  Ver reportes
                </button>
              </div>
            </div>
            <RevenueBarChart
              rows={summary.monthly_revenue ?? []}
              currency={settings.currency}
            />
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Unidades</h2>
              <button
                type="button"
                onClick={() => navigate("/properties")}
                className="text-xs font-medium text-primary hover:underline"
              >
                Ver todas
              </button>
            </div>
            <UnitsDonutChart
              total={summary.units}
              occupied={summary.occupied}
              vacant={summary.vacant}
              turnover={summary.turnover ?? 0}
              unavailable={summary.unavailable ?? 0}
            />
          </Card>
        </section>

        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Órdenes abiertas</h2>
              <button
                type="button"
                onClick={() => navigate("/maintenance")}
                className="text-xs font-medium text-primary hover:underline"
              >
                Ver todas
              </button>
            </div>
            {summary.recent_work_orders.length === 0 ? (
              <Empty icon={<CheckCircle2 className="h-5 w-5" />} title="Al día" message="No hay órdenes abiertas." />
            ) : (
              <ul className="divide-y">
                {summary.recent_work_orders.map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{w.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[w.property_name, w.unit_name].filter(Boolean).join(" · ") || "Sin asignar"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <PriorityBadge priority={w.priority} />
                      <StatusBadge status={w.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Contratos por vencer</h2>
              <button
                type="button"
                onClick={() => navigate("/leases")}
                className="text-xs font-medium text-primary hover:underline"
              >
                Ver todas
              </button>
            </div>
            {summary.upcoming_expirations.length === 0 ? (
              <Empty icon={<CheckCircle2 className="h-5 w-5" />} title="Nada en 120 días" message="No hay contratos por vencer." />
            ) : (
              <ul className="divide-y">
                {summary.upcoming_expirations.map((l) => {
                  const today = toIsoDate(new Date());
                  const days = daysBetween(today, l.end_date);
                  return (
                    <li key={l.id} className="flex items-center justify-between gap-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {l.tenant_first_name || "—"} {l.tenant_last_name || ""}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[l.property_name, l.unit_name].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <div className="font-medium text-foreground">{formatDate(l.end_date)}</div>
                        <div className={cn(
                          "text-muted-foreground",
                          days <= 14 && "text-destructive font-medium",
                        )}>
                          {days < 0 ? "Ya terminó" : days === 0 ? "Hoy" : `en ${days} ${days === 1 ? "día" : "días"}`}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </section>
    </PageShell>
  );
}

function deltaText(current: number, previous?: number): string {
  if (previous === undefined || previous === null) return "Este mes";
  if (previous === 0) return current > 0 ? "Nuevo este mes" : "Sin cambio vs. mes anterior";
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return "Igual que el mes anterior";
  return `${pct > 0 ? "↑ +" : "↓ "}${pct}% vs. mes anterior`;
}

function RevenueBarChart({
  rows,
  currency,
}: {
  rows: { period: string; label: string; billed: number; collected: number }[];
  currency: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-muted-foreground">
        Sin datos de cargos todavía.
      </div>
    );
  }
  const max = Math.max(1, ...rows.flatMap((r) => [r.billed, r.collected]));
  return (
    <div className="flex h-52 items-end justify-between gap-2 pt-4">
      {rows.map((r) => {
        const billedH = Math.max(r.billed > 0 ? 4 : 0, Math.round((r.billed / max) * 100));
        const collectedH = Math.max(r.collected > 0 ? 4 : 0, Math.round((r.collected / max) * 100));
        return (
          <div
            key={r.period}
            className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
            title={`${r.label}: Generado ${formatMoney(r.billed, currency)} · Cobrado ${formatMoney(r.collected, currency)}`}
          >
            <div className="flex w-full max-w-[3.25rem] flex-1 items-end justify-center gap-1">
              <div
                className="w-1/2 rounded-t-sm bg-indigo-500/90 transition-all duration-300"
                style={{ height: `${billedH}%` }}
              />
              <div
                className="w-1/2 rounded-t-sm bg-emerald-500/90 transition-all duration-300"
                style={{ height: `${collectedH}%` }}
              />
            </div>
            <span className="text-[11px] capitalize text-muted-foreground">{r.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function UnitsDonutChart({
  total,
  occupied,
  vacant,
  turnover,
  unavailable,
}: {
  total: number;
  occupied: number;
  vacant: number;
  turnover: number;
  unavailable: number;
}) {
  const radius = 56;
  const stroke = 16;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { label: "Ocupadas", value: occupied, color: "#6366f1" },
    { label: "Vacantes", value: vacant, color: "#10b981" },
    { label: "Preparación", value: turnover, color: "#f59e0b" },
    { label: "No disp.", value: unavailable, color: "#52525b" },
  ].filter((s) => s.value > 0);
  const denom = Math.max(1, total);
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative flex size-40 items-center justify-center">
        <svg viewBox="0 0 144 144" className="size-full -rotate-90" aria-label="Distribución de unidades">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={stroke}
          />
          {segments.map((seg) => {
            const len = (seg.value / denom) * circumference;
            const el = (
              <circle
                key={seg.label}
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${circumference - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-semibold tabular-nums">{total}</span>
          <span className="text-[11px] text-muted-foreground">Unidades</span>
        </div>
      </div>
      <div className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        <span className="flex items-center justify-between gap-2 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-indigo-500" aria-hidden />
            Ocupadas
          </span>
          <span className="font-medium tabular-nums text-foreground">{occupied}</span>
        </span>
        <span className="flex items-center justify-between gap-2 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            Vacantes
          </span>
          <span className="font-medium tabular-nums text-foreground">{vacant}</span>
        </span>
        {turnover > 0 && (
          <span className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-amber-500" aria-hidden />
              Preparación
            </span>
            <span className="font-medium tabular-nums text-foreground">{turnover}</span>
          </span>
        )}
        {unavailable > 0 && (
          <span className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-zinc-500" aria-hidden />
              No disp.
            </span>
            <span className="font-medium tabular-nums text-foreground">{unavailable}</span>
          </span>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  label, value, sub, icon, tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  tone?: "default" | "positive" | "warn" | "danger";
}) {
  return (
    <Card
      className={cn(
        "relative px-3 py-2.5",
        tone === "warn" && "bg-warning-tint",
        tone === "danger" && "bg-destructive-tint",
      )}
    >
      <span
        className={cn(
          "absolute right-3 top-2.5 opacity-60",
          tone === "positive"
            ? "text-success"
            : tone === "warn"
              ? "text-warning"
              : tone === "danger"
                ? "text-destructive"
                : "text-muted-foreground",
        )}
        aria-hidden
      >
        {icon}
      </span>
      <div
        className={cn(
          "data text-[1.375rem] font-semibold leading-tight tracking-[-0.01em]",
          tone === "positive" && "text-success",
          tone === "warn" && "text-warning",
          tone === "danger" && "text-destructive",
        )}
      >
        {value}
      </div>
      <div className="section-label mt-0.5">{label}</div>
      {/* Fixed height: toggling the comparison line must never shift the row. */}
      <div className="mt-1 h-4 truncate text-xs text-muted-foreground">{sub}</div>
    </Card>
  );
}

function Empty({
  icon, title, message,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-8 text-center">
      <span className="text-muted-foreground">{icon}</span>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{message}</p>
    </div>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    urgent: "bg-destructive-tint text-destructive",
    high: "bg-warning-tint text-warning",
    normal: "bg-info-tint text-info",
    low: "bg-muted text-muted-foreground",
  };
  return (
    <span className={cn(
      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
      map[priority] ?? map.normal,
    )}>
      {priority === "urgent" && <CircleAlert className="h-3 w-3" />}
      {priorityLabel(priority)}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    open: "secondary",
    assigned: "default",
    in_progress: "default",
    completed: "outline",
    cancelled: "outline",
  };
  return <Badge variant={(map[status] ?? "secondary") as never}>{workStatusLabel(status)}</Badge>;
}

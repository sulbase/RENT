import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { api } from "@/api";
import { useApp } from "@/context";
import { addMonths, currentPeriod, formatDate, formatMoney, formatPeriod } from "@/lib/utils";
import { chargeStatusLabel } from "@/lib/labels";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ChargeStatus } from "@/types";

type ReportResponse = {
  income: {
    billed: number;
    collected: number;
    pending: number;
    overdue: number;
    waived: number;
    by_kind: { rent: number; parking: number; late_fee: number };
    rows: Array<{
      id: string;
      period: string;
      kind: string;
      status: string;
      due_date: string;
      amount: number;
      amount_paid: number;
      balance: number;
      property_name: string;
      unit_name: string;
      tenant_name: string;
    }>;
  };
  delinquency: Array<{
    id: string;
    period: string;
    kind: string;
    due_date: string;
    balance: number;
    days_overdue: number;
    property_name: string;
    unit_name: string;
    tenant_name: string;
  }>;
  occupancy: {
    total: number;
    occupied: number;
    vacant: number;
    turnover: number;
    unavailable: number;
    occupancy_rate: number;
    potential_lost_rent: number;
  };
  expiring_leases: Array<{
    id: string;
    end_date: string;
    monthly_rent: number;
    days_left: number;
    property_name: string;
    unit_name: string;
    tenant_name: string;
  }>;
};

function kindLabel(kind: string): string {
  if (kind === "parking") return "Estacionamiento";
  if (kind === "late_fee") return "Multa por retraso";
  return "Renta";
}

function csvCell(value: string | number): string {
  const s = String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export function ReportsPage() {
  const app = useApp();
  const [period, setPeriod] = useState(currentPeriod());
  const [propertyFilter, setPropertyFilter] = useState("all");
  const [expiringDays, setExpiringDays] = useState("120");
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const currency = app.settings.currency;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ period, expiring_days: expiringDays });
    if (propertyFilter !== "all") qs.set("property_id", propertyFilter);
    void api<ReportResponse>("GET", `/api/reports/summary?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err: Error) => {
        if (!cancelled) app.setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, propertyFilter, expiringDays, app.setError]);

  function exportCsv() {
    if (!data) return;
    const headers = [
      "Período",
      "Propiedad",
      "Unidad",
      "Inquilino",
      "Tipo",
      "Vence",
      "Cargo (USD)",
      "Pagado (USD)",
      "Saldo (USD)",
      "Estado",
    ];
    const lines = [
      headers.map(csvCell).join(","),
      ...data.income.rows.map((r) =>
        [
          r.period,
          r.property_name,
          r.unit_name,
          r.tenant_name,
          kindLabel(r.kind),
          r.due_date,
          r.amount.toFixed(2),
          r.amount_paid.toFixed(2),
          r.balance.toFixed(2),
          chargeStatusLabel(r.status as ChargeStatus),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte-rent-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <PageShell
      title="Reportes"
      meta="Ingresos, morosidad, ocupación y vencimientos"
      actions={
        <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={!data || data.income.rows.length === 0}>
          <Download className="size-4" aria-hidden />
          Exportar CSV
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 rounded-md border border-border bg-card px-1 py-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setPeriod((p) => addMonths(p, -1))}
            aria-label="Mes anterior"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-[8.5rem] text-center text-sm font-medium capitalize">
            {formatPeriod(period)}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setPeriod((p) => addMonths(p, 1))}
            aria-label="Mes siguiente"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <Select value={propertyFilter} onValueChange={setPropertyFilter}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Todas las propiedades" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas las propiedades</SelectItem>
            {app.properties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading || !data ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Cargando reportes…</Card>
      ) : (
        <Tabs defaultValue="income">
          <TabsList>
            <TabsTrigger value="income">Ingresos</TabsTrigger>
            <TabsTrigger value="delinquency">
              Morosidad ({data.delinquency.length})
            </TabsTrigger>
            <TabsTrigger value="occupancy">Ocupación</TabsTrigger>
            <TabsTrigger value="expiring">
              Por vencer ({data.expiring_leases.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="income" className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="Cargos" value={formatMoney(data.income.billed, currency)} />
              <Stat label="Cobrado" value={formatMoney(data.income.collected, currency)} tone="positive" />
              <Stat label="Pendiente" value={formatMoney(data.income.pending, currency)} tone="warn" />
              <Stat label="Vencido" value={formatMoney(data.income.overdue, currency)} tone="danger" />
              <Stat label="Condonado" value={formatMoney(data.income.waived, currency)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Renta" value={formatMoney(data.income.by_kind.rent, currency)} />
              <Stat label="Estacionamiento" value={formatMoney(data.income.by_kind.parking, currency)} />
              <Stat label="Multas" value={formatMoney(data.income.by_kind.late_fee, currency)} />
            </div>
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Propiedad · Unidad</TableHead>
                    <TableHead>Inquilino</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Vence</TableHead>
                    <TableHead className="text-right">Cargo</TableHead>
                    <TableHead className="text-right">Pagado</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.income.rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                        No hay cargos en {formatPeriod(period)}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.income.rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          {r.property_name} · <span className="font-medium">{r.unit_name}</span>
                        </TableCell>
                        <TableCell>{r.tenant_name}</TableCell>
                        <TableCell>{kindLabel(r.kind)}</TableCell>
                        <TableCell>{formatDate(r.due_date)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(r.amount, currency)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(r.amount_paid, currency)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(r.balance, currency)}</TableCell>
                        <TableCell>{chargeStatusLabel(r.status as ChargeStatus)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          <TabsContent value="delinquency" className="mt-4">
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Propiedad · Unidad</TableHead>
                    <TableHead>Inquilino</TableHead>
                    <TableHead>Concepto</TableHead>
                    <TableHead>Venció</TableHead>
                    <TableHead className="text-right">Días atraso</TableHead>
                    <TableHead className="text-right">Saldo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.delinquency.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                        Sin saldos vencidos.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.delinquency.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          {r.property_name} · <span className="font-medium">{r.unit_name}</span>
                        </TableCell>
                        <TableCell>{r.tenant_name}</TableCell>
                        <TableCell>{kindLabel(r.kind)}</TableCell>
                        <TableCell>{formatDate(r.due_date)}</TableCell>
                        <TableCell className="text-right tabular-nums text-destructive">{r.days_overdue}</TableCell>
                        <TableCell className="text-right tabular-nums font-medium">{formatMoney(r.balance, currency)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>

          <TabsContent value="occupancy" className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Stat label="Ocupación" value={`${data.occupancy.occupancy_rate}%`} tone="positive" />
              <Stat label="Ocupadas" value={String(data.occupancy.occupied)} />
              <Stat label="Vacantes" value={String(data.occupancy.vacant)} tone="warn" />
              <Stat label="En preparación" value={String(data.occupancy.turnover)} />
              <Stat label="Renta potencial perdida" value={formatMoney(data.occupancy.potential_lost_rent, currency)} tone="danger" />
            </div>
          </TabsContent>

          <TabsContent value="expiring" className="mt-4 space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Próximos</span>
              <Select value={expiringDays} onValueChange={setExpiringDays}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 días</SelectItem>
                  <SelectItem value="60">60 días</SelectItem>
                  <SelectItem value="90">90 días</SelectItem>
                  <SelectItem value="120">120 días</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Card className="overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Propiedad · Unidad</TableHead>
                    <TableHead>Inquilino</TableHead>
                    <TableHead>Vence</TableHead>
                    <TableHead className="text-right">Días restantes</TableHead>
                    <TableHead className="text-right">Renta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.expiring_leases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                        Sin contratos por vencer en este rango.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.expiring_leases.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          {r.property_name} · <span className="font-medium">{r.unit_name}</span>
                        </TableCell>
                        <TableCell>{r.tenant_name}</TableCell>
                        <TableCell>{formatDate(r.end_date)}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.days_left}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(r.monthly_rent, currency)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </PageShell>
  );
}

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "positive" | "warn" | "danger";
}) {
  const color =
    tone === "positive"
      ? "text-success"
      : tone === "warn"
        ? "text-warning"
        : tone === "danger"
          ? "text-destructive"
          : "";
  return (
    <Card className="p-4">
      <div className="stat-label">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${color}`}>{value}</div>
    </Card>
  );
}

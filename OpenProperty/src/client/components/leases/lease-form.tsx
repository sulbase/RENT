import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/context";
import { toIsoDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { leaseStatusLabel } from "@/lib/labels";
import type { Lease, LeaseStatus, Tenant, Unit } from "@/types";
import { leaseHoldsUnit } from "../../../shared/lease-unit";
import { clampRentDueDay } from "../../../shared/rent-due-day";
import { RentDueDaySelect } from "@/components/rent-due-day-select";

const OPEN_STATUSES: LeaseStatus[] = ["upcoming", "active"];
const DEFAULT_LEASE_YEARS = 2;
const INCLUDED_SERVICE_OPTIONS = ["Agua", "Luz", "Internet", "Alícuota", "Gas"] as const;

function addYearsIso(iso: string, years: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const year = Number(m[1]) + years;
  const month = Number(m[2]) - 1;
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const day = Math.min(Number(m[3]), lastDayOfMonth);
  return toIsoDate(new Date(year, month, day));
}

type GuaranteeMode = "amount" | "months";

const DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function leaseCloseLabel(status: LeaseStatus): string {
  return status === "active" ? "Terminar" : "Eliminar";
}

export function leaseCloseTitle(status: LeaseStatus): string {
  return status === "active" ? "¿Terminar este contrato?" : "¿Eliminar este contrato?";
}

export function leaseCloseDescription(status: LeaseStatus): string {
  if (status === "active") {
    return "Pasa a terminado y la unidad queda libre. Se conservan fechas, cargos y pagos. Se borran fotos y PDF.";
  }
  return "Se elimina el contrato y sus archivos. Un borrador no tiene historial de pagos.";
}

export function useLeaseForm({
  lease,
  defaults,
  resetKey,
}: {
  lease?: Lease;
  defaults?: { unit_id?: string; primary_tenant_id?: string };
  resetKey: unknown;
}) {
  const app = useApp();
  const [units, setUnits] = useState<Unit[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);

  const [propertyId, setPropertyId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [endEdited, setEndEdited] = useState(false);
  const [rent, setRent] = useState("0");
  const [deposit, setDeposit] = useState("0");
  const [guaranteeMode, setGuaranteeMode] = useState<GuaranteeMode>("amount");
  const [guaranteeMonths, setGuaranteeMonths] = useState("1");
  const [dueDay, setDueDay] = useState("1");
  const [lateFee, setLateFee] = useState("0");
  const [lateFeeOn, setLateFeeOn] = useState(false);
  const [graceDays, setGraceDays] = useState("5");
  const [vehicleFee, setVehicleFee] = useState("0");
  const [vehicleFeeOn, setVehicleFeeOn] = useState(false);
  const [occupantCount, setOccupantCount] = useState("");
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [includedServices, setIncludedServices] = useState<string[]>([]);
  const [status, setStatus] = useState<LeaseStatus>("upcoming");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [u, t, existing] = await Promise.all([app.listUnits(), app.listTenants(), app.listLeases()]);
        setUnits(u);
        setTenants(t);
        setLeases(existing);
      } catch (err) {
        app.setError((err as Error).message);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  useEffect(() => {
    setPropertyId("");
    setUnitId(lease?.unit_id ?? defaults?.unit_id ?? "");
    setTenantId(lease?.primary_tenant_id ?? defaults?.primary_tenant_id ?? "");
    const today = toIsoDate(new Date());
    setStart(lease?.start_date ?? today);
    setEnd(lease?.end_date ?? addYearsIso(today, DEFAULT_LEASE_YEARS));
    setEndEdited(Boolean(lease?.end_date));
    setRent(String(lease?.monthly_rent ?? 0));
    setDeposit(String(lease?.deposit ?? 0));
    const months = lease?.metadata?.guarantee_months;
    setGuaranteeMode(months ? "months" : "amount");
    setGuaranteeMonths(String(months ?? 1));
    setDueDay(
      String(clampRentDueDay(lease?.rent_due_day ?? app.settings.default_rent_due_day)),
    );
    const fee = Number(lease?.late_fee ?? 0);
    setLateFeeOn(fee > 0);
    setLateFee(fee > 0 ? String(lease?.late_fee ?? 0) : "0");
    const grace = lease?.late_fee_grace_days;
    setGraceDays(grace && grace >= 1 && grace <= 5 ? String(grace) : "5");
    const parkingFee = Number(lease?.vehicle_monthly_fee ?? 0);
    setVehicleFeeOn(parkingFee > 0);
    setVehicleFee(parkingFee > 0 ? parkingFee.toFixed(2) : "0");
    const meta = (lease?.metadata ?? {}) as Record<string, unknown>;
    setOccupantCount(meta.occupant_count != null ? String(meta.occupant_count) : "");
    setPetsAllowed(Boolean(meta.pets_allowed));
    setIncludedServices(
      Array.isArray(meta.included_services)
        ? meta.included_services.filter((s): s is string => typeof s === "string")
        : [],
    );
    setStatus(lease?.status ?? "upcoming");
    setNotes(lease?.notes ?? "");
  }, [resetKey, lease, defaults, app.settings]);

  const takenUnitIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of leases) {
      if (item.id === lease?.id) continue;
      if (leaseHoldsUnit(item.status)) ids.add(item.unit_id);
    }
    return ids;
  }, [leases, lease?.id]);
  const selectableUnits = useMemo(
    () => units.filter((unit) => !takenUnitIds.has(unit.id)),
    [units, takenUnitIds],
  );
  const properties = useMemo(() => {
    const names = new Map<string, string>();
    for (const unit of selectableUnits) {
      names.set(unit.property_id, unit.property_name ?? "—");
    }
    return [...names.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [selectableUnits]);
  const unitsInProperty = useMemo(
    () => selectableUnits.filter((unit) => unit.property_id === propertyId),
    [selectableUnits, propertyId],
  );

  useEffect(() => {
    if (!unitId) return;
    const unit = units.find((item) => item.id === unitId);
    if (unit) setPropertyId(unit.property_id);
  }, [unitId, units]);

  const selectedUnit = useMemo(() => units.find((u) => u.id === unitId), [units, unitId]);
  useEffect(() => {
    if (!lease && selectedUnit && Number.parseFloat(rent) === 0) {
      setRent(String(selectedUnit.market_rent ?? 0));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUnit?.id]);

  function pickProperty(nextPropertyId: string) {
    setPropertyId(nextPropertyId);
    const stillThere = selectableUnits.some(
      (unit) => unit.id === unitId && unit.property_id === nextPropertyId,
    );
    if (!stillThere) setUnitId("");
  }

  const monthsCount = Math.min(24, Math.max(1, Number.parseInt(guaranteeMonths, 10) || 1));
  const guaranteeTotal =
    guaranteeMode === "months"
      ? Math.round(monthsCount * (Number.parseFloat(rent) || 0) * 100) / 100
      : Number.parseFloat(deposit) || 0;

  const ready = Boolean(unitId && start && end);

  async function save(): Promise<boolean> {
    if (!ready) return false;
    setSaving(true);
    try {
      const payload = {
        unit_id: unitId,
        primary_tenant_id: tenantId || null,
        start_date: start,
        end_date: end,
        monthly_rent: Number.parseFloat(rent) || 0,
        deposit: guaranteeTotal,
        guarantee_months: guaranteeMode === "months" ? monthsCount : null,
        rent_due_day: clampRentDueDay(Number.parseInt(dueDay, 10) || 1),
        late_fee: lateFeeOn ? Number.parseFloat(lateFee) || 0 : 0,
        late_fee_grace_days: lateFeeOn ? Number(graceDays) : null,
        vehicle_monthly_fee: vehicleFeeOn ? Number.parseFloat(vehicleFee) || 0 : 0,
        occupant_count: occupantCount.trim() ? Number.parseInt(occupantCount, 10) || null : null,
        pets_allowed: petsAllowed,
        included_services: includedServices,
        status,
        notes: notes.trim() || null,
      };
      if (lease) {
        await app.updateLease(lease.id, payload);
      } else {
        await app.createLease(payload);
      }
      return true;
    } catch (err) {
      app.setError((err as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  function changeStart(nextStart: string) {
    setStart(nextStart);
    if (!lease && !endEdited && nextStart) {
      const nextEnd = addYearsIso(nextStart, DEFAULT_LEASE_YEARS);
      if (nextEnd) setEnd(nextEnd);
    }
  }

  function changeEnd(nextEnd: string) {
    setEnd(nextEnd);
    setEndEdited(Boolean(nextEnd));
  }

  return {
    lease,
    tenants,
    setTenants,
    properties,
    unitsInProperty,
    selectableUnits,
    propertyId,
    pickProperty,
    unitId,
    setUnitId,
    tenantId,
    setTenantId,
    start,
    setStart: changeStart,
    end,
    setEnd: changeEnd,
    rent,
    setRent,
    deposit,
    setDeposit,
    guaranteeMode,
    setGuaranteeMode,
    guaranteeMonths,
    setGuaranteeMonths,
    guaranteeTotal,
    dueDay,
    setDueDay,
    lateFee,
    setLateFee,
    lateFeeOn,
    setLateFeeOn,
    graceDays,
    setGraceDays,
    vehicleFee,
    setVehicleFee,
    vehicleFeeOn,
    setVehicleFeeOn,
    occupantCount,
    setOccupantCount,
    petsAllowed,
    setPetsAllowed,
    includedServices,
    setIncludedServices,
    status,
    setStatus,
    notes,
    setNotes,
    saving,
    ready,
    save,
  };
}

export type LeaseFormApi = ReturnType<typeof useLeaseForm>;

const OPTIONAL_ADD_BTN =
  "h-8 min-w-[17.5rem] justify-center px-3 text-sm";

export function LeaseFields({ form }: { form: LeaseFormApi }) {
  const app = useApp();
  const { lease } = form;
  const currency = app.settings.currency;
  const [tenantSearch, setTenantSearch] = useState("");
  const [tenantOpen, setTenantOpen] = useState(false);
  const [tenantLimit, setTenantLimit] = useState(25);

  const selectedTenant = useMemo(
    () => form.tenants.find((t) => t.id === form.tenantId) ?? null,
    [form.tenants, form.tenantId],
  );

  const sortedTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    const list = [...form.tenants].sort((a, b) =>
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
    );
    if (!q) return list;
    return list.filter((t) => {
      const hay = `${t.first_name} ${t.last_name} ${t.email ?? ""} ${t.government_id ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [form.tenants, tenantSearch]);

  const visibleTenants = useMemo(
    () => sortedTenants.slice(0, tenantLimit),
    [sortedTenants, tenantLimit],
  );
  return (
    <div className="grid gap-4">
      <div>
        <Label>Estado</Label>
        {lease && !leaseHoldsUnit(lease.status) ? (
          <p className="mt-2 text-sm font-medium">{leaseStatusLabel(lease.status)}</p>
        ) : (
          <Select value={form.status} onValueChange={(v) => form.setStatus(v as LeaseStatus)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPEN_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {leaseStatusLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Propiedad</Label>
          <Select value={form.propertyId || undefined} onValueChange={form.pickProperty}>
            <SelectTrigger>
              <SelectValue placeholder="Elige una propiedad" />
            </SelectTrigger>
            <SelectContent>
              {form.properties.map((property) => (
                <SelectItem key={property.id} value={property.id}>
                  {property.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Unidad</Label>
          <Select value={form.unitId} onValueChange={(v) => form.setUnitId(v || "")} disabled={!form.propertyId}>
            <SelectTrigger>
              <SelectValue placeholder={form.propertyId ? "Elige una unidad" : "Primero elige una propiedad"} />
            </SelectTrigger>
            <SelectContent>
              {form.unitsInProperty.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {form.selectableUnits.length === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">Todas las unidades ya tienen contrato.</p>
          )}
        </div>
      </div>
      <div className="relative space-y-2">
        <Label htmlFor="l-tenant">Inquilino principal</Label>
        <Input
          id="l-tenant"
          autoComplete="off"
          placeholder="Buscar o elegir inquilino…"
          value={
            tenantOpen
              ? tenantSearch
              : selectedTenant
                ? `${selectedTenant.first_name} ${selectedTenant.last_name}`
                : ""
          }
          onFocus={() => {
            setTenantSearch("");
            setTenantLimit(25);
            setTenantOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setTenantOpen(false), 150);
          }}
          onChange={(e) => {
            setTenantSearch(e.target.value);
            setTenantLimit(25);
            setTenantOpen(true);
          }}
        />
        {tenantOpen && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-md border border-border bg-popover p-1 shadow-md">
            {visibleTenants.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-sm hover:bg-muted ${
                  t.id === form.tenantId ? "bg-muted font-medium" : ""
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  form.setTenantId(t.id);
                  setTenantSearch("");
                  setTenantOpen(false);
                }}
              >
                <span className="truncate">
                  {t.first_name} {t.last_name}
                </span>
                {t.government_id ? (
                  <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                    {t.government_id}
                  </span>
                ) : null}
              </button>
            ))}
            {visibleTenants.length === 0 && (
              <div className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias</div>
            )}
            {sortedTenants.length > tenantLimit && (
              <button
                type="button"
                className="w-full rounded-sm px-2.5 py-1.5 text-center text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setTenantLimit((n) => n + 25);
                }}
              >
                Cargar más ({sortedTenants.length - tenantLimit} restantes)
              </button>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="l-occupants">Número de ocupantes</Label>
          <Input
            id="l-occupants"
            type="number"
            min={1}
            max={99}
            value={form.occupantCount}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                form.setOccupantCount("");
                return;
              }
              const count = Number(raw);
              if (!Number.isFinite(count)) return;
              form.setOccupantCount(String(Math.min(99, Math.max(1, Math.trunc(count)))));
            }}
            placeholder="Ej. 2"
          />
        </div>
        <div className="flex items-end pb-1">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.petsAllowed}
              onChange={(e) => form.setPetsAllowed(e.target.checked)}
              className="size-4 rounded border-border"
            />
            Mascotas permitidas
          </label>
        </div>
      </div>
      <div>
        <Label>Servicios incluidos</Label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {INCLUDED_SERVICE_OPTIONS.map((service) => {
            const active = form.includedServices.includes(service);
            return (
              <button
                key={service}
                type="button"
                onClick={() =>
                  form.setIncludedServices(
                    active
                      ? form.includedServices.filter((s) => s !== service)
                      : [...form.includedServices, service],
                  )
                }
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  active
                    ? "border-primary bg-primary/10 font-medium text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                {service}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="l-start">Inicio</Label>
          <Input
            id="l-start"
            type="date"
            className="cursor-pointer"
            value={form.start}
            onChange={(e) => form.setStart(e.target.value)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                // Algunos navegadores bloquean showPicker fuera de un gesto directo.
              }
            }}
          />
        </div>
        <div>
          <Label htmlFor="l-end">Fin</Label>
          <Input
            id="l-end"
            type="date"
            className="cursor-pointer"
            value={form.end}
            onChange={(e) => form.setEnd(e.target.value)}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker?.();
              } catch {
                // Algunos navegadores bloquean showPicker fuera de un gesto directo.
              }
            }}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="l-rent">Renta mensual</Label>
          <MoneyInput id="l-rent" value={form.rent} currency={currency} onChange={form.setRent} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="l-dep">Garantía</Label>
          <Select value={form.guaranteeMode} onValueChange={(v) => form.setGuaranteeMode(v as GuaranteeMode)}>
            <SelectTrigger className="w-full" aria-label="Tipo de garantía">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="amount">Monto fijo</SelectItem>
              <SelectItem value="months">Meses de renta</SelectItem>
            </SelectContent>
          </Select>
          {form.guaranteeMode === "amount" ? (
            <MoneyInput
              id="l-dep"
              value={form.deposit}
              currency={currency}
              onChange={form.setDeposit}
            />
          ) : (
            <div className="flex items-center gap-2">
              <Input
                id="l-dep"
                type="number"
                min={1}
                max={24}
                step={1}
                className="flex-1"
                value={form.guaranteeMonths}
                onChange={(e) => form.setGuaranteeMonths(e.target.value)}
                aria-label="Meses de renta en garantía"
              />
              <span className="shrink-0 text-sm text-muted-foreground">meses</span>
            </div>
          )}
          {form.guaranteeMode === "months" && (
            <p className="text-xs text-muted-foreground">
              {DOLLARS.format(form.guaranteeTotal)} · se recalcula con la renta mensual
            </p>
          )}
        </div>
      </div>
      <RentDueDaySelect
        id="l-day"
        label="Día de pago"
        value={form.dueDay}
        onChange={form.setDueDay}
      />
      {form.lateFeeOn ? (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="l-late">Multa por retraso</Label>
            <MoneyInput id="l-late" value={form.lateFee} currency={currency} onChange={form.setLateFee} />
          </div>
          <div>
            <Label htmlFor="l-grace">Días de gracia</Label>
            <Select value={form.graceDays} onValueChange={form.setGraceDays}>
              <SelectTrigger id="l-grace" aria-label="Días de gracia">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["1", "2", "3", "4", "5"].map((day) => (
                  <SelectItem key={day} value={day}>
                    {day} {day === "1" ? "día" : "días"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Button
              type="button"
              variant="default"
              className="h-8 px-3 text-sm"
              onClick={() => {
                form.setLateFeeOn(false);
                form.setLateFee("0");
              }}
            >
              Quitar multa
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="default"
          className={OPTIONAL_ADD_BTN}
          onClick={() => form.setLateFeeOn(true)}
        >
          Agregar multa por retraso
        </Button>
      )}
      {form.vehicleFeeOn ? (
        <div className="space-y-2">
          <Label htmlFor="l-vehicle">Valor por vehículo / mes</Label>
          <MoneyInput id="l-vehicle" value={form.vehicleFee} currency={currency} onChange={form.setVehicleFee} />
          <p className="text-xs text-muted-foreground">
            Al generar el mes se cobra este monto por cada vehículo del contrato, hasta 3. Si quitas el cobro, los
            vehículos registrados siguen igual; no se creará cargo de estacionamiento.
          </p>
          <Button
            type="button"
            variant="default"
            className="h-8 px-3 text-sm"
            onClick={() => {
              form.setVehicleFeeOn(false);
              form.setVehicleFee("0");
            }}
          >
            Quitar cobro por vehículo
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="default"
          className={OPTIONAL_ADD_BTN}
          onClick={() => form.setVehicleFeeOn(true)}
        >
          Agregar cobro por vehículo
        </Button>
      )}
      <div>
        <Label htmlFor="l-notes">Notas</Label>
        <Textarea id="l-notes" value={form.notes} onChange={(e) => form.setNotes(e.target.value)} rows={3} />
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { setFormatPrefs } from "../lib/format-prefs";
import type {
  Property,
  Unit,
  Tenant,
  Lease,
  RentCharge,
  Vendor,
  WorkOrder,
  NewProperty,
  NewUnit,
  NewTenant,
  NewLease,
  NewWorkOrder,
  NewVendor,
} from "../types";
import { RENT_AREA_UNIT, RENT_DEFAULT_CURRENCY, RENT_DEFAULT_TIMEZONE } from "../../shared/locale-ec";
import { clampRentDueDay } from "../../shared/rent-due-day";

export interface AppSettings {
  default_rent_due_day: number;
  late_fee_amount: number;
  late_fee_grace_days: number;
  currency: string;
  timezone: string;
  language: "es" | "en";
  date_format: "dd/MM/yyyy" | "MM/dd/yyyy" | "yyyy-MM-dd";
  area_unit: typeof RENT_AREA_UNIT;
  landlord_first_name: string;
  landlord_last_name: string;
  landlord_email: string;
  landlord_government_id: string;
  bank_holder: string;
  bank_name: string;
  bank_account_type: "" | "ahorros" | "corriente";
  bank_account: string;
  bank_clabe: string;
}

const DEFAULT_SETTINGS: AppSettings = {
  default_rent_due_day: 1,
  late_fee_amount: 50,
  late_fee_grace_days: 5,
  currency: RENT_DEFAULT_CURRENCY,
  timezone: RENT_DEFAULT_TIMEZONE,
  language: "es",
  date_format: "dd/MM/yyyy",
  area_unit: "m2",
  landlord_first_name: "",
  landlord_last_name: "",
  landlord_email: "",
  landlord_government_id: "",
  bank_holder: "",
  bank_name: "",
  bank_account_type: "",
  bank_account: "",
  bank_clabe: "",
};

export function parseSettings(raw: Record<string, string>): AppSettings {
  const num = (key: "default_rent_due_day" | "late_fee_amount" | "late_fee_grace_days", fallback: number) => {
    const v = parseFloat(raw[key]);
    return Number.isFinite(v) ? v : fallback;
  };
  const language = raw.language === "en" ? "en" : "es";
  const dateFormat =
    raw.date_format === "MM/dd/yyyy" || raw.date_format === "yyyy-MM-dd"
      ? raw.date_format
      : "dd/MM/yyyy";
  const areaUnit = RENT_AREA_UNIT;
  const parsed: AppSettings = {
    default_rent_due_day: clampRentDueDay(
      num("default_rent_due_day", DEFAULT_SETTINGS.default_rent_due_day),
    ),
    late_fee_amount: num("late_fee_amount", DEFAULT_SETTINGS.late_fee_amount),
    late_fee_grace_days: num("late_fee_grace_days", DEFAULT_SETTINGS.late_fee_grace_days),
    currency: RENT_DEFAULT_CURRENCY,
    timezone: raw.timezone || DEFAULT_SETTINGS.timezone,
    language,
    date_format: dateFormat,
    area_unit: areaUnit,
    landlord_first_name: raw.landlord_first_name?.trim() ?? "",
    landlord_last_name: raw.landlord_last_name?.trim() ?? "",
    landlord_email: raw.landlord_email?.trim() ?? "",
    landlord_government_id: raw.landlord_government_id?.trim() ?? "",
    bank_holder: raw.bank_holder?.trim() ?? "",
    bank_name: raw.bank_name?.trim() ?? "",
    bank_account_type:
      raw.bank_account_type === "ahorros" || raw.bank_account_type === "corriente"
        ? raw.bank_account_type
        : "",
    bank_account: raw.bank_account?.trim() ?? "",
    bank_clabe: raw.bank_clabe?.trim() ?? "",
  };
  setFormatPrefs({
    language: parsed.language,
    dateFormat: parsed.date_format,
    areaUnit: parsed.area_unit,
  });
  return parsed;
}

export function useAppState() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setErrorRaw] = useState<string | null>(null);
  const [success, setSuccessRaw] = useState<string | null>(null);

  const setError = useCallback((message: string | null) => {
    setErrorRaw(message);
    if (message) setSuccessRaw(null);
  }, []);

  const setSuccess = useCallback((message: string | null) => {
    setSuccessRaw(message);
    if (message) setErrorRaw(null);
  }, []);

  // Lookup loaders ─────────────────────────────────────────────────

  const refreshLookups = useCallback(async () => {
    const [props, vens, st] = await Promise.all([
      api<{ properties: Property[] }>("GET", "/api/properties"),
      api<{ vendors: Vendor[] }>("GET", "/api/vendors").catch(() => ({ vendors: [] })),
      api<{ settings: Record<string, string> }>("GET", "/api/settings").catch(() => ({ settings: {} })),
    ]);
    setProperties(props.properties);
    setVendors(vens.vendors);
    setSettings(parseSettings(st.settings));
  }, []);

  const applySettings = useCallback((raw: Record<string, string>) => {
    setSettings(parseSettings(raw));
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const body: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) body[k] = String(v);
    }
    const res = await api<{ settings: Record<string, string> }>("PUT", "/api/settings", body);
    setSettings(parseSettings(res.settings));
  }, []);

  // Initial load.
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await refreshLookups();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshLookups]);

  // Property mutations ─────────────────────────────────────────────

  const createProperty = useCallback(async (data: NewProperty) => {
    const res = await api<{ property: Property }>("POST", "/api/properties", data);
    await refreshLookups();
    return res.property;
  }, [refreshLookups]);

  const updateProperty = useCallback(async (id: string, patch: Partial<NewProperty>) => {
    const res = await api<{ property: Property }>("PUT", `/api/properties/${id}`, patch);
    await refreshLookups();
    return res.property;
  }, [refreshLookups]);

  const deleteProperty = useCallback(async (id: string) => {
    await api("DELETE", `/api/properties/${id}`);
    await refreshLookups();
  }, [refreshLookups]);

  // Unit mutations ─────────────────────────────────────────────────

  const listUnits = useCallback(async (propertyId?: string): Promise<Unit[]> => {
    const path = propertyId ? `/api/units?property_id=${propertyId}` : "/api/units";
    const data = await api<{ units: Unit[] }>("GET", path);
    return data.units;
  }, []);

  const createUnit = useCallback(async (data: NewUnit) => {
    const res = await api<{ unit: Unit }>("POST", "/api/units", data);
    await refreshLookups();
    return res.unit;
  }, [refreshLookups]);

  const updateUnit = useCallback(async (id: string, patch: Partial<NewUnit>) => {
    const res = await api<{ unit: Unit }>("PUT", `/api/units/${id}`, patch);
    await refreshLookups();
    return res.unit;
  }, [refreshLookups]);

  const deleteUnit = useCallback(async (id: string) => {
    await api("DELETE", `/api/units/${id}`);
    await refreshLookups();
  }, [refreshLookups]);

  // Tenant mutations ───────────────────────────────────────────────

  const listTenants = useCallback(async (q?: string): Promise<Tenant[]> => {
    const path = q ? `/api/tenants?q=${encodeURIComponent(q)}` : "/api/tenants";
    const data = await api<{ tenants: Tenant[] }>("GET", path);
    return data.tenants;
  }, []);

  const createTenant = useCallback(async (data: NewTenant) => {
    const res = await api<{ tenant: Tenant }>("POST", "/api/tenants", data);
    return res.tenant;
  }, []);

  const updateTenant = useCallback(async (id: string, patch: Partial<NewTenant>) => {
    const res = await api<{ tenant: Tenant }>("PUT", `/api/tenants/${id}`, patch);
    return res.tenant;
  }, []);

  const deleteTenant = useCallback(async (id: string) => {
    await api("DELETE", `/api/tenants/${id}`);
  }, []);

  // Lease mutations ────────────────────────────────────────────────

  const listLeases = useCallback(async (params?: { tenant_id?: string; unit_id?: string; status?: string }): Promise<Lease[]> => {
    const qs = new URLSearchParams();
    if (params?.tenant_id) qs.set("tenant_id", String(params.tenant_id));
    if (params?.unit_id) qs.set("unit_id", String(params.unit_id));
    if (params?.status) qs.set("status", params.status);
    const path = qs.toString() ? `/api/leases?${qs.toString()}` : "/api/leases";
    const data = await api<{ leases: Lease[] }>("GET", path);
    return data.leases;
  }, []);

  const createLease = useCallback(async (data: NewLease) => {
    const res = await api<{ lease: Lease }>("POST", "/api/leases", data);
    await refreshLookups();
    return res.lease;
  }, [refreshLookups]);

  const updateLease = useCallback(async (id: string, patch: Partial<NewLease>) => {
    const res = await api<{ lease: Lease }>("PUT", `/api/leases/${id}`, patch);
    await refreshLookups();
    return res.lease;
  }, [refreshLookups]);

  const deleteLease = useCallback(async (id: string) => {
    await api("DELETE", `/api/leases/${id}`);
    await refreshLookups();
  }, [refreshLookups]);

  // Rent / payments ────────────────────────────────────────────────

  const listCharges = useCallback(async (params?: {
    period?: string;
    status?: string;
    property_id?: string;
  }): Promise<RentCharge[]> => {
    const qs = new URLSearchParams();
    if (params?.period) qs.set("period", params.period);
    if (params?.status) qs.set("status", params.status);
    if (params?.property_id) qs.set("property_id", params.property_id);
    const path = qs.toString() ? `/api/rent-charges?${qs.toString()}` : "/api/rent-charges";
    const data = await api<{ charges: RentCharge[] }>("GET", path);
    return data.charges;
  }, []);

  const generateCharges = useCallback(async (period: string) => {
    const data = await api<{ created: number; period: string }>("POST", "/api/rent-charges/generate", { period });
    return data;
  }, []);

  const recordPayment = useCallback(async (input: {
    charge_id: string;
    amount: number;
    method?: string;
    reference?: string | null;
    notes?: string | null;
    paid_at?: string;
  }) => {
    const res = await api<{ charge: RentCharge }>("POST", "/api/payments", input);
    return res.charge;
  }, []);

  // Vendor mutations ───────────────────────────────────────────────

  const createVendor = useCallback(async (data: NewVendor) => {
    const res = await api<{ vendor: Vendor }>("POST", "/api/vendors", data);
    await refreshLookups();
    return res.vendor;
  }, [refreshLookups]);

  const updateVendor = useCallback(async (id: string, patch: Partial<NewVendor>) => {
    const res = await api<{ vendor: Vendor }>("PUT", `/api/vendors/${id}`, patch);
    await refreshLookups();
    return res.vendor;
  }, [refreshLookups]);

  const deleteVendor = useCallback(async (id: string) => {
    await api("DELETE", `/api/vendors/${id}`);
    await refreshLookups();
  }, [refreshLookups]);

  // Work order mutations ───────────────────────────────────────────

  const listWorkOrders = useCallback(async (params?: { status?: string; property_id?: string }): Promise<WorkOrder[]> => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.property_id) qs.set("property_id", String(params.property_id));
    const path = qs.toString() ? `/api/work-orders?${qs.toString()}` : "/api/work-orders";
    const data = await api<{ work_orders: WorkOrder[] }>("GET", path);
    return data.work_orders;
  }, []);

  const createWorkOrder = useCallback(async (data: NewWorkOrder) => {
    const res = await api<{ work_order: WorkOrder }>("POST", "/api/work-orders", data);
    return res.work_order;
  }, []);

  const updateWorkOrder = useCallback(async (id: string, patch: Partial<NewWorkOrder>) => {
    const res = await api<{ work_order: WorkOrder }>("PUT", `/api/work-orders/${id}`, patch);
    return res.work_order;
  }, []);

  const deleteWorkOrder = useCallback(async (id: string) => {
    await api("DELETE", `/api/work-orders/${id}`);
  }, []);

  return {
    // data
    properties, vendors, settings,
    loading, error, setError, success, setSuccess,
    // refresh
    refreshLookups,
    // settings
    updateSettings,
    applySettings,
    // properties / units
    createProperty, updateProperty, deleteProperty,
    listUnits, createUnit, updateUnit, deleteUnit,
    // tenants
    listTenants, createTenant, updateTenant, deleteTenant,
    // leases
    listLeases, createLease, updateLease, deleteLease,
    // rent
    listCharges, generateCharges, recordPayment,
    // vendors
    createVendor, updateVendor, deleteVendor,
    // work orders
    listWorkOrders, createWorkOrder, updateWorkOrder, deleteWorkOrder,
  };
}

export type AppStateValue = ReturnType<typeof useAppState>;

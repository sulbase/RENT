import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { api } from "@/api";
import { useApp } from "@/context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Tenant } from "@/types";
import {
  GOVERNMENT_ID_MAX,
  MARITAL_STATUSES,
  OCCUPANT_COUNT_MAX,
  TENANT_MONTHLY_INCOME_MAX,
  type MaritalStatus,
  isValidTenantBirthDate,
  maxTenantBirthDate,
} from "../../../shared/tenant-profile";
import {
  ecuadorPhoneDigits,
  parseEcuadorMobilePhone,
} from "../../../shared/ecuador-phone";

type HouseholdContact = {
  id: string;
  first_name: string;
  last_name: string;
  relationship: string;
  phone: string;
  phone_number?: string;
};

const EMPTY_EMERGENCY = {
  emergencyContactId: null as string | null,
  emergencyFirstName: "",
  emergencyLastName: "",
  emergencyRelationship: "",
  emergencyPhone: "",
};

export type TenantFormState = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dob: string;
  employer: string;
  income: string;
  governmentId: string;
  marital: MaritalStatus | "";
  occupation: string;
  workAddress: string;
  previousAddress: string;
  occupants: string;
  notes: string;
} & typeof EMPTY_EMERGENCY;

function emergencyFromHousehold(contact: HouseholdContact): Pick<
  TenantFormState,
  "emergencyContactId" | "emergencyFirstName" | "emergencyLastName" | "emergencyRelationship" | "emergencyPhone"
> {
  const digits = contact.phone_number
    ? ecuadorPhoneDigits(contact.phone_number)
    : ecuadorPhoneDigits(contact.phone.replace(/^\+\d+\s*/, ""));
  return {
    emergencyContactId: contact.id,
    emergencyFirstName: contact.first_name,
    emergencyLastName: contact.last_name,
    emergencyRelationship: contact.relationship,
    emergencyPhone: digits,
  };
}

function formFromTenantOnly(tenant?: Tenant): TenantFormState {
  const legacy = tenant?.emergency_contact?.trim();
  return {
    firstName: tenant?.first_name ?? "",
    lastName: tenant?.last_name ?? "",
    email: tenant?.email ?? "",
    phone: tenant?.phone ? ecuadorPhoneDigits(tenant.phone) : "",
    dob: tenant?.date_of_birth ?? "",
    employer: tenant?.employer ?? "",
    income: tenant?.monthly_income ? String(tenant.monthly_income) : "",
    governmentId: tenant?.government_id ?? "",
    marital: tenant?.marital_status ?? "",
    occupation: tenant?.occupation ?? "",
    workAddress: tenant?.work_address ?? "",
    previousAddress: tenant?.previous_address ?? "",
    occupants: tenant?.occupant_count != null ? String(tenant.occupant_count) : "",
    notes: tenant?.notes ?? "",
    ...EMPTY_EMERGENCY,
    ...(legacy ? { emergencyFirstName: legacy } : {}),
  };
}

function emergencyCompletion(form: TenantFormState): "empty" | "partial" | "complete" {
  const parts = [
    form.emergencyFirstName.trim(),
    form.emergencyLastName.trim(),
    form.emergencyRelationship.trim(),
    form.emergencyPhone.trim(),
  ];
  const any = parts.some(Boolean);
  const all = parts.every(Boolean);
  if (!any) return "empty";
  if (all) return "complete";
  return "partial";
}

async function syncPrimaryEmergencyContact(
  tenantId: string,
  form: TenantFormState,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = emergencyCompletion(form);
  if (mode === "partial") {
    return { ok: false, error: "Completa nombre, apellido, parentesco y teléfono del contacto de emergencia" };
  }
  if (mode === "empty") {
    if (form.emergencyContactId) {
      await api("DELETE", `/api/tenants/${tenantId}/emergency-contacts/${form.emergencyContactId}`);
    }
    return { ok: true };
  }
  const body = {
    first_name: form.emergencyFirstName.trim(),
    last_name: form.emergencyLastName.trim(),
    relationship: form.emergencyRelationship.trim(),
    phone: form.emergencyPhone.trim(),
  };
  if (form.emergencyContactId) {
    await api("PUT", `/api/tenants/${tenantId}/emergency-contacts/${form.emergencyContactId}`, body);
  } else {
    await api("POST", `/api/tenants/${tenantId}/emergency-contacts`, body);
  }
  return { ok: true };
}

export function useTenantForm(tenant: Tenant | undefined, resetKey: unknown) {
  const app = useApp();
  const [form, setForm] = useState<TenantFormState>(() => formFromTenantOnly(tenant));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const base = formFromTenantOnly(tenant);
    setForm(base);
    if (!tenant?.id) return;
    void api<{ contacts: HouseholdContact[] }>("GET", `/api/tenants/${tenant.id}/household`)
      .then((data) => {
        if (cancelled) return;
        const contacts = data.contacts ?? [];
        if (contacts.length > 0) {
          setForm((current) => ({
            ...current,
            ...emergencyFromHousehold(contacts[0]),
          }));
        }
      })
      .catch(() => {
        /* ficha sigue sin contactos estructurados */
      });
    return () => {
      cancelled = true;
    };
  }, [tenant, resetKey]);

  const ready = form.firstName.trim() !== "" && form.lastName.trim() !== "";

  async function save(): Promise<Tenant | null> {
    if (!ready) return null;
    const phoneRaw = form.phone.trim();
    let phone: string | null = null;
    if (phoneRaw) {
      phone = parseEcuadorMobilePhone(phoneRaw);
      if (!phone) {
        app.setError("Teléfono no válido");
        return null;
      }
    }
    const dob = form.dob.trim();
    if (dob && !isValidTenantBirthDate(dob)) {
      app.setError("El inquilino debe tener al menos 18 años");
      return null;
    }
    const emergMode = emergencyCompletion(form);
    if (emergMode === "partial") {
      app.setError("Completa nombre, apellido, parentesco y teléfono del contacto de emergencia");
      return null;
    }
    if (emergMode === "complete") {
      const emergPhone = parseEcuadorMobilePhone(form.emergencyPhone.trim());
      if (!emergPhone) {
        app.setError("Teléfono del contacto de emergencia no válido");
        return null;
      }
    }
    const incomeValue = form.income ? Number.parseFloat(form.income) : null;
    if (
      incomeValue !== null &&
      (!Number.isFinite(incomeValue) || incomeValue < 0 || incomeValue > TENANT_MONTHLY_INCOME_MAX)
    ) {
      app.setError("El ingreso mensual debe estar entre $0 y $1,000,000.00 USD");
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        email: form.email.trim() || null,
        phone,
        date_of_birth: dob || null,
        employer: form.employer.trim() || null,
        monthly_income: incomeValue,
        government_id: form.governmentId.trim() || null,
        marital_status: form.marital || null,
        occupation: form.occupation.trim() || null,
        work_address: form.workAddress.trim() || null,
        previous_address: form.previousAddress.trim() || null,
        occupant_count:
          form.occupants === ""
            ? null
            : Math.min(OCCUPANT_COUNT_MAX, Math.max(0, Number.parseInt(form.occupants, 10) || 0)),
        emergency_contact: null,
        notes: form.notes.trim() || null,
      };
      const saved = tenant
        ? await app.updateTenant(tenant.id, payload)
        : await app.createTenant(payload);
      const sync = await syncPrimaryEmergencyContact(saved.id, form);
      if (!sync.ok) {
        app.setError(sync.error);
        return saved;
      }
      return saved;
    } catch (err) {
      app.setError((err as Error).message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  return { form, setForm, saving, ready, save };
}

export function TenantFields({
  form,
  setForm,
}: {
  form: TenantFormState;
  setForm: (update: (current: TenantFormState) => TenantFormState) => void;
}) {
  const set = <K extends keyof TenantFormState>(key: K, value: TenantFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const emergencySummary = [form.emergencyFirstName.trim(), form.emergencyLastName.trim()]
    .filter(Boolean)
    .join(" ");
  const maxBirthDate = maxTenantBirthDate();

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="t-first">Nombre</Label>
          <Input id="t-first" value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="t-last">Apellido</Label>
          <Input id="t-last" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="t-email">Correo</Label>
          <Input id="t-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="t-phone">Teléfono</Label>
          <Input
            id="t-phone"
            value={form.phone}
            onChange={(e) => set("phone", ecuadorPhoneDigits(e.target.value))}
            inputMode="numeric"
            maxLength={10}
            placeholder="0996321520"
            autoComplete="tel"
          />
        </div>
      </div>
      <div>
        <Label htmlFor="t-dob">Fecha de nacimiento</Label>
        <Input
          id="t-dob"
          type="date"
          value={form.dob}
          max={maxBirthDate}
          onChange={(e) => set("dob", e.target.value)}
          className="max-w-xs"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="t-emp">Empleador</Label>
          <Input id="t-emp" value={form.employer} onChange={(e) => set("employer", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="t-inc">Ingreso mensual (USD)</Label>
          <MoneyInput
            id="t-inc"
            currency="USD"
            value={form.income}
            onChange={(raw) => {
              if (raw !== "" && Number.parseFloat(raw) > TENANT_MONTHLY_INCOME_MAX) return;
              set("income", raw);
            }}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="t-id">Documento de identidad</Label>
          <Input
            id="t-id"
            value={form.governmentId}
            maxLength={GOVERNMENT_ID_MAX}
            onChange={(e) => set("governmentId", e.target.value.slice(0, GOVERNMENT_ID_MAX))}
          />
          <p className="mt-1 text-xs text-muted-foreground">Máximo {GOVERNMENT_ID_MAX} caracteres</p>
        </div>
        <div>
          <Label>Estado civil</Label>
          <Select value={form.marital || undefined} onValueChange={(value) => set("marital", value as MaritalStatus)}>
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar" />
            </SelectTrigger>
            <SelectContent>
              {MARITAL_STATUSES.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor="t-occ">Ocupación</Label>
        <Input
          id="t-occ"
          value={form.occupation}
          maxLength={80}
          onChange={(e) => set("occupation", e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="t-work">Dirección de trabajo</Label>
        <Input
          id="t-work"
          value={form.workAddress}
          maxLength={200}
          onChange={(e) => set("workAddress", e.target.value)}
        />
      </div>
      <div>
        <Label htmlFor="t-prev">Dirección anterior</Label>
        <Input
          id="t-prev"
          value={form.previousAddress}
          maxLength={200}
          onChange={(e) => set("previousAddress", e.target.value)}
        />
      </div>

      <div className="rounded-md border border-border">
        <button
          type="button"
          onClick={() => setEmergencyOpen((open) => !open)}
          aria-expanded={emergencyOpen}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/40"
        >
          <span>
            Contacto de emergencia
            {!emergencyOpen && emergencySummary ? (
              <span className="ml-2 font-normal text-muted-foreground">{emergencySummary}</span>
            ) : null}
          </span>
          <ChevronDown
            className={`size-4 shrink-0 text-muted-foreground transition-transform ${
              emergencyOpen ? "rotate-180" : ""
            }`}
            aria-hidden
          />
        </button>
        {emergencyOpen ? (
          <div className="border-t border-border p-4 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="t-ec-first">Nombre</Label>
                <Input
                  id="t-ec-first"
                  value={form.emergencyFirstName}
                  maxLength={40}
                  onChange={(e) => set("emergencyFirstName", e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="t-ec-last">Apellido</Label>
                <Input
                  id="t-ec-last"
                  value={form.emergencyLastName}
                  maxLength={40}
                  onChange={(e) => set("emergencyLastName", e.target.value)}
                />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="t-ec-rel">Parentesco</Label>
                <Input
                  id="t-ec-rel"
                  value={form.emergencyRelationship}
                  maxLength={80}
                  onChange={(e) => set("emergencyRelationship", e.target.value)}
                  placeholder="Madre, cónyuge…"
                />
              </div>
              <div>
                <Label htmlFor="t-ec-phone">Teléfono</Label>
                <Input
                  id="t-ec-phone"
                  value={form.emergencyPhone}
                  onChange={(e) => set("emergencyPhone", ecuadorPhoneDigits(e.target.value))}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="0996321520"
                  autoComplete="tel"
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div>
        <Label htmlFor="t-notes">Notas</Label>
        <Textarea id="t-notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} />
      </div>
    </div>
  );
}
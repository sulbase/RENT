import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { propertyTypeLabel } from "@/lib/labels";
import { colorClasses } from "@/lib/utils";
import type { Property, PropertyType } from "@/types";
import {
  buildPropertyYearOptions,
  isPropertyType,
  isValidPropertyYear,
  PROPERTY_TYPES,
} from "../../../shared/property-types";
import {
  ecuadorCityOptions,
  ecuadorProvinceOptions,
  isEcuadorCity,
  isEcuadorProvince,
} from "../../../shared/ecuador-locations";
import {
  PROPERTY_ADDRESS_MAX,
  PROPERTY_NAME_MAX,
  PROPERTY_NOTES_MAX,
  PROPERTY_ZIP_MAX,
} from "../../../shared/property-fields";

const TYPES: PropertyType[] = [...PROPERTY_TYPES];
const YEAR_OPTIONS = buildPropertyYearOptions();
const YEAR_NONE = "__none__";
const LOCATION_NONE = "__none__";

const COLORS: { value: string; label: string }[] = [
  { value: "sky", label: "Celeste" },
  { value: "emerald", label: "Esmeralda" },
  { value: "amber", label: "Ámbar" },
  { value: "rose", label: "Rosa" },
  { value: "violet", label: "Violeta" },
  { value: "fuchsia", label: "Fucsia" },
  { value: "teal", label: "Verde azulado" },
  { value: "orange", label: "Naranja" },
  { value: "slate", label: "Pizarra" },
];

export type PropertyFormState = {
  name: string;
  type: PropertyType;
  address: string;
  city: string;
  state: string;
  zip: string;
  yearBuilt: string;
  color: string;
  notes: string;
};

export function emptyPropertyForm(property?: Property): PropertyFormState {
  return {
    name: property?.name ?? "",
    type: (property?.type as PropertyType) ?? "single_family",
    address: property?.address ?? "",
    city: property?.city ?? "",
    state: property?.state ?? "",
    zip: property?.zip ?? "",
    yearBuilt: property?.year_built ? String(property.year_built) : "",
    color: property?.color ?? "sky",
    notes: property?.notes ?? "",
  };
}

export function usePropertyForm(property: Property | undefined, resetKey: unknown) {
  const app = useApp();
  const [form, setForm] = useState<PropertyFormState>(() => emptyPropertyForm(property));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(emptyPropertyForm(property));
  }, [property, resetKey]);

  async function save(): Promise<Property | null> {
    if (!form.name.trim()) return null;
    if (!isPropertyType(form.type)) {
      app.setError("Elige un tipo de propiedad de la lista");
      return null;
    }
    let yearBuilt: number | null = null;
    if (form.yearBuilt.trim()) {
      const y = Number.parseInt(form.yearBuilt, 10);
      if (!isValidPropertyYear(y)) {
        app.setError("Elige un año de construcción de la lista");
        return null;
      }
      yearBuilt = y;
    }
    const province = form.state.trim();
    const city = form.city.trim();
    if (city && !province) {
      app.setError("Elige primero la provincia");
      return null;
    }
    if (province && isEcuadorProvince(province) && city && !isEcuadorCity(province, city)) {
      app.setError("Elige una ciudad (cantón) de la provincia seleccionada");
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        address: form.address.trim() || null,
        city: city || null,
        state: province || null,
        zip: form.zip.trim() || null,
        year_built: yearBuilt,
        color: form.color,
        notes: form.notes.trim() || null,
      };
      return property
        ? await app.updateProperty(property.id, payload)
        : await app.createProperty(payload);
    } catch (err) {
      app.setError((err as Error).message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  return { form, setForm, saving, save };
}

export function PropertyFields({
  form,
  setForm,
}: {
  form: PropertyFormState;
  setForm: (update: (current: PropertyFormState) => PropertyFormState) => void;
}) {
  const set = <K extends keyof PropertyFormState>(key: K, value: PropertyFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const provinceOptions = useMemo(() => ecuadorProvinceOptions(form.state), [form.state]);
  const cityOptions = useMemo(
    () => (form.state.trim() ? ecuadorCityOptions(form.state, form.city) : []),
    [form.state, form.city],
  );
  const provinceValue = form.state.trim() || LOCATION_NONE;
  const cityValue = form.city.trim() || LOCATION_NONE;

  return (
    <div className="grid gap-4">
      <div>
        <Label htmlFor="prop-name">Nombre</Label>
        <Input
          id="prop-name"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="Edificio Central"
          maxLength={PROPERTY_NAME_MAX}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Tipo</Label>
          <Select value={form.type} onValueChange={(v) => set("type", v as PropertyType)}>
            <SelectTrigger>
              <SelectValue placeholder="Selecciona el tipo" />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((value) => (
                <SelectItem key={value} value={value}>
                  {propertyTypeLabel(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Color</Label>
          <Select value={form.color} onValueChange={(v) => set("color", v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLORS.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  <span className="flex items-center gap-2">
                    <span className={`h-3 w-3 rounded-full ${colorClasses(c.value).dot}`} />
                    <span>{c.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor="prop-addr">Dirección</Label>
        <Input
          id="prop-addr"
          value={form.address}
          onChange={(e) => set("address", e.target.value)}
          placeholder="Av. Principal 123"
          maxLength={PROPERTY_ADDRESS_MAX}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Provincia</Label>
          <Select
            value={provinceValue}
            onValueChange={(v) => {
              if (v === LOCATION_NONE) {
                setForm((current) => ({ ...current, state: "", city: "" }));
                return;
              }
              setForm((current) => ({
                ...current,
                state: v,
                city: isEcuadorCity(v, current.city) ? current.city : "",
              }));
            }}
          >
            <SelectTrigger id="prop-state">
              <SelectValue placeholder="Selecciona la provincia" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={LOCATION_NONE}>Sin especificar</SelectItem>
              {provinceOptions.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Ciudad (cantón)</Label>
          <Select
            value={cityValue}
            disabled={!form.state.trim()}
            onValueChange={(v) => set("city", v === LOCATION_NONE ? "" : v)}
          >
            <SelectTrigger id="prop-city">
              <SelectValue
                placeholder={form.state.trim() ? "Selecciona la ciudad" : "Primero la provincia"}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={LOCATION_NONE}>Sin especificar</SelectItem>
              {cityOptions.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor="prop-zip">Código postal</Label>
        <Input
          id="prop-zip"
          value={form.zip}
          onChange={(e) => set("zip", e.target.value)}
          placeholder="170150"
          inputMode="numeric"
          maxLength={PROPERTY_ZIP_MAX}
        />
      </div>
      <div>
        <Label>Año de construcción</Label>
        <Select
          value={form.yearBuilt.trim() ? form.yearBuilt : YEAR_NONE}
          onValueChange={(v) => set("yearBuilt", v === YEAR_NONE ? "" : v)}
        >
          <SelectTrigger id="prop-year">
            <SelectValue placeholder="Sin especificar" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={YEAR_NONE}>Sin especificar</SelectItem>
            {YEAR_OPTIONS.map((year) => (
              <SelectItem key={year} value={String(year)}>
                {year}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="prop-notes">Notas</Label>
        <Textarea
          id="prop-notes"
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          rows={3}
          maxLength={PROPERTY_NOTES_MAX}
        />
      </div>
    </div>
  );
}

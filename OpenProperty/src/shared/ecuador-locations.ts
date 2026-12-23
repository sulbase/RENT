import catalog from "./data/ecuador-locations.json";

const PROVINCES = catalog.provinces as readonly string[];
const CITIES = catalog.citiesByProvince as Readonly<Record<string, readonly string[]>>;

export const ECUADOR_PROVINCES: readonly string[] = PROVINCES;

export function ecuadorCitiesForProvince(province: string): readonly string[] {
  const key = province.trim();
  return CITIES[key] ?? [];
}

export function isEcuadorProvince(province: string): boolean {
  return PROVINCES.includes(province.trim());
}

export function isEcuadorCity(province: string, city: string): boolean {
  const cities = ecuadorCitiesForProvince(province);
  return cities.includes(city.trim());
}

/** Incluye valores legacy (p. ej. datos demo USA) que no están en el catálogo. */
export function ecuadorProvinceOptions(current?: string | null): string[] {
  const base = [...PROVINCES];
  const v = current?.trim();
  if (v && !base.includes(v)) base.unshift(v);
  return base;
}

export function ecuadorCityOptions(province: string, current?: string | null): string[] {
  const base = [...ecuadorCitiesForProvince(province)];
  const v = current?.trim();
  if (v && !base.includes(v)) base.unshift(v);
  return base;
}
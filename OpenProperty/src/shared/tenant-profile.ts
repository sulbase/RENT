/** Longest common personal ID in this product's locale: a CURP is 18 characters. */
export const GOVERNMENT_ID_MAX = 18;
export const TENANT_MIN_AGE_YEARS = 18;
export const TENANT_MIN_BIRTH_YEAR = 1900;

function isRealIsoDate(iso: string): boolean {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function isoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Última fecha de nacimiento permitida (hoy menos la edad mínima). */
export function maxTenantBirthDate(
  minAgeYears = TENANT_MIN_AGE_YEARS,
  today = new Date(),
): string {
  const year = today.getFullYear() - minAgeYears;
  const month = today.getMonth();
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const day = Math.min(today.getDate(), lastDayOfMonth);
  return isoDateLocal(new Date(year, month, day));
}

export function isValidTenantBirthDate(
  birthIso: string,
  minAgeYears = TENANT_MIN_AGE_YEARS,
  today = new Date(),
): boolean {
  if (!isRealIsoDate(birthIso)) return false;
  const year = Number(birthIso.slice(0, 4));
  if (year < TENANT_MIN_BIRTH_YEAR) return false;
  return birthIso <= maxTenantBirthDate(minAgeYears, today);
}
export const OCCUPANT_COUNT_MAX = 99;
export const TENANT_MONTHLY_INCOME_MAX = 1_000_000;

export const MARITAL_STATUSES = [
  { value: "soltero", label: "Soltero/a" },
  { value: "casado", label: "Casado/a" },
  { value: "divorciado", label: "Divorciado/a" },
  { value: "viudo", label: "Viudo/a" },
  { value: "union_libre", label: "Unión libre" },
  { value: "separado", label: "Separado/a" },
] as const;

export type MaritalStatus = (typeof MARITAL_STATUSES)[number]["value"];

export function maritalStatusLabel(value: string | null | undefined): string {
  return MARITAL_STATUSES.find((item) => item.value === value)?.label ?? "—";
}

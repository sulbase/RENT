/** Valores de `properties.type` (enum Postgres `property_type`). */
export const PROPERTY_TYPES = [
  "single_family",
  "multi_family",
  "condo",
  "townhouse",
  "commercial",
] as const;

export type PropertyTypeValue = (typeof PROPERTY_TYPES)[number];

export function isPropertyType(value: string): value is PropertyTypeValue {
  return (PROPERTY_TYPES as readonly string[]).includes(value);
}

const MIN_YEAR = 1800;

export function buildPropertyYearOptions(now = new Date()): number[] {
  const max = now.getFullYear() + 1;
  const years: number[] = [];
  for (let y = max; y >= MIN_YEAR; y -= 1) years.push(y);
  return years;
}

export function isValidPropertyYear(year: number): boolean {
  const max = new Date().getFullYear() + 1;
  return Number.isInteger(year) && year >= MIN_YEAR && year <= max;
}
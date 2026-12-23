import { RENT_AREA_UNIT } from "../../shared/locale-ec";

export type DateFormat = "dd/MM/yyyy" | "MM/dd/yyyy" | "yyyy-MM-dd";
export type AreaUnit = typeof RENT_AREA_UNIT;

export type FormatPrefs = {
  language: "es" | "en";
  dateFormat: DateFormat;
  areaUnit: AreaUnit;
};

const prefs: FormatPrefs = {
  language: "es",
  dateFormat: "dd/MM/yyyy",
  areaUnit: RENT_AREA_UNIT,
};

export function setFormatPrefs(next: Omit<FormatPrefs, "areaUnit"> & { areaUnit?: AreaUnit }): void {
  prefs.language = next.language;
  prefs.dateFormat = next.dateFormat;
  prefs.areaUnit = RENT_AREA_UNIT;
}

export function getFormatPrefs(): FormatPrefs {
  return { language: prefs.language, dateFormat: prefs.dateFormat, areaUnit: RENT_AREA_UNIT };
}

/**
 * Área guardada en `units.sqft` (nombre legacy): valor en m² sin conversión.
 */
export function formatArea(areaM2: number | null | undefined): string {
  if (areaM2 == null || Number.isNaN(areaM2)) return "";
  const shown = Math.round(areaM2 * 10) / 10;
  return `${shown} m²`;
}

/** Entero m² para persistir (columna legacy `sqft`). */
export function parseAreaM2Input(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}
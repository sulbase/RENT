/** Móvil Ecuador: 9 dígitos (9xxxxxxxx) o 10 con cero (09xxxxxxxx). */
export const ECUADOR_MOBILE_DIGITS_MAX = 10;

export function ecuadorPhoneDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, ECUADOR_MOBILE_DIGITS_MAX);
}

/** Devuelve forma canónica 10 dígitos con 0, o null si no es válido. */
export function parseEcuadorMobilePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("593") && (d.length === 12 || d.length === 13)) {
    d = d.slice(3);
  }
  if (d.length === 9 && d.startsWith("9")) return `0${d}`;
  if (d.length === 10 && d.startsWith("09")) return d;
  return null;
}

export function isEcuadorMobilePhone(raw: string): boolean {
  return parseEcuadorMobilePhone(raw) !== null;
}
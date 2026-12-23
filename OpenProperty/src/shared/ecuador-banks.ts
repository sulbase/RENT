/** Principales bancos y cooperativas de Ecuador. */
export const ECUADOR_BANKS = [
  "Banco Pichincha",
  "Banco Guayaquil",
  "Banco del Pacífico",
  "Produbanco",
  "Banco Bolivariano",
  "Banco Internacional",
  "Banco del Austro",
  "Banco de Loja",
  "Banco Solidario",
  "Banco de Machala",
  "Banco General Rumiñahui",
  "Banco ProCredit",
  "Banco Amazonas",
  "Banco Desarrollo",
  "Diners Club",
  "Cooperativa JEP",
  "Cooperativa Jardín Azuayo",
  "Cooperativa Policía Nacional",
  "Cooperativa 29 de Octubre",
  "Cooperativa Oscus",
  "Cooperativa Alianza del Valle",
  "Cooperativa Andalucía",
  "Mutualista Pichincha",
] as const;

/** Incluye un valor previo si no está en el catálogo (p. ej. banco extranjero o cooperativa local). */
export function ecuadorBankOptions(current?: string | null): string[] {
  const base: string[] = [...ECUADOR_BANKS];
  const value = current?.trim();
  if (value && !base.includes(value)) base.unshift(value);
  return base;
}

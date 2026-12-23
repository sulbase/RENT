/**
 * Genera src/shared/data/ecuador-locations.json desde openadmindata.org (CC-BY-4.0).
 * Uso: node scripts/build-ecuador-locations.mjs [ruta-canton.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const input = resolve(root, process.argv[2] ?? "scripts/_ec-cantons-raw.json");
const output = resolve(root, "src/shared/data/ecuador-locations.json");

const raw = JSON.parse(readFileSync(input, "utf8"));
const citiesByProvince = {};

for (const row of raw.entities ?? []) {
  const province = row.parent_name_local?.trim();
  const city = row.name_local?.trim();
  if (!province || !city) continue;
  if (!citiesByProvince[province]) citiesByProvince[province] = new Set();
  citiesByProvince[province].add(city);
}

const provinces = Object.keys(citiesByProvince).sort((a, b) => a.localeCompare(b, "es"));
const citiesByProvinceSorted = {};
for (const p of provinces) {
  citiesByProvinceSorted[p] = [...citiesByProvince[p]].sort((a, b) => a.localeCompare(b, "es"));
}

const payload = {
  source: "https://openadmindata.org/api/v1/ec/canton.json (CC-BY-4.0)",
  generated: new Date().toISOString().slice(0, 10),
  provinces,
  citiesByProvince: citiesByProvinceSorted,
};

writeFileSync(output, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Escrito ${output} — ${provinces.length} provincias, ${raw.count ?? raw.entities.length} cantones.`);
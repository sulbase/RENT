/**
 * Genera .env desde 1Password (`op read`).
 * Ítem API Credential: DATABASE_URL suele estar en `username`; pooled en custom field.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VAULT = "RENT";
const ITEM = "6vlomzo6ia4puce5kdh26jahia";

function opRead(segment) {
  const ref = `op://${VAULT}/${ITEM}/${segment}`;
  return execSync(`op read "${ref}"`, { encoding: "utf8" }).trim();
}

function opReadFirst(segments) {
  for (const segment of segments) {
    try {
      const value = opRead(segment);
      if (value) return value;
    } catch {
      /* try next */
    }
  }
  throw new Error(`Ningún segmento funcionó: ${segments.join(", ")}`);
}

function looksLikeDbUrl(value) {
  return /^postgres(ql)?:\/\//i.test(value);
}

function readDbUrl() {
  const segments = ["DATABASE_POOLED_URL", "DATABASE_URL", "username", "credential"];
  for (const segment of segments) {
    try {
      const value = opRead(segment);
      if (looksLikeDbUrl(value)) return value;
    } catch {
      /* siguiente */
    }
  }
  throw new Error(
    "Pon la URL postgres real en el campo DATABASE_POOLED_URL (o en username). No uses el texto literal DATABASE_URL.",
  );
}

const pooled = readDbUrl();
const env = {
  DATABASE_URL: () => pooled,
  DATABASE_POOLED_URL: () => pooled,
  SUPABASE_ANON_KEY: () => opRead("SUPABASE_ANON_KEY"),
  VITE_SUPABASE_URL: () => opRead("VITE_SUPABASE_URL"),
  VITE_SUPABASE_ANON_KEY: () => opRead("VITE_SUPABASE_ANON_KEY"),
  SUPABASE_JWT_SECRET: () => opRead("SUPABASE_JWT_SECRET"),
  VITE_AUTH_REDIRECT_URL: () => opRead("VITE_AUTH_REDIRECT_URL"),
};

const lines = [
  "# Generado por scripts/pull-env-from-op.mjs — no editar; usa 1Password.",
  "",
];

for (const [key, read] of Object.entries(env)) {
  try {
    lines.push(`${key}=${quote(read())}`);
  } catch (e) {
    console.error(`No se pudo leer ${key}:`, e.message ?? e);
    process.exit(1);
  }
}

lines.push("");
writeFileSync(resolve(root, ".env"), lines.join("\n"), "utf8");
console.log("Escrito:", resolve(root, ".env"));

function quote(value) {
  if (/[\s#"']/.test(value)) return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return value;
}
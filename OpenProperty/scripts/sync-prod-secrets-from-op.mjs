/**
 * Sincroniza secretos del Worker `rent` (producción) desde 1Password.
 * Patrón: tecnoquito apps/worker/scripts/sync-staging-secrets-from-op.mjs
 *
 * Requiere: op autenticado; CLOUDFLARE_API_TOKEN (p. ej. op read op://rent/ci/credential).
 * Vault rent; ítem rent-worker (production).
 */
import { execSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VAULT = "rent";
const ITEM = "rent-worker (production)";

const KEYS = [
  { key: "DATABASE_URL", field: "DATABASE_URL" },
  { key: "SUPABASE_JWT_SECRET", field: "SUPABASE_JWT_SECRET" },
  { key: "FIRMA_API_KEY", field: "FIRMA_API_KEY" },
  { key: "FIRMA_WEBHOOK_SECRET", field: "FIRMA_WEBHOOK_SECRET" },
  { key: "GEMINI_API_KEY", field: "GEMINI_API_KEY" },
];

function opRead(entry) {
  const ref = `op://${VAULT}/${ITEM}/${entry.field}`;
  const value = execSync(`op read "${ref}"`, { encoding: "utf8" }).trim();
  if (!value) throw new Error(`Vacío: ${entry.key} (${ref})`);
  return [entry.key, value];
}

const out = Object.fromEntries(
  KEYS.map((k) => {
    try {
      return opRead(k);
    } catch {
      return null;
    }
  }).filter(Boolean),
);

if (Object.keys(out).length === 0) {
  console.error("Ningún secreto leído. Revisá rent-worker (production) en el vault rent.");
  process.exit(1);
}

const json = JSON.stringify(out);
execSync("pnpm exec wrangler secret bulk", {
  input: json,
  stdio: ["pipe", "inherit", "inherit"],
  cwd: root,
});
console.log("Secretos prod sincronizados:", Object.keys(out).join(", "));
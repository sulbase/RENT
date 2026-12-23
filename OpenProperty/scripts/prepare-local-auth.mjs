/**
 * Genera `.dev.vars` para wrangler desde process.env (op run) o `.env` (respaldo).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = resolve(root, ".env");
const localPath = resolve(root, ".env.local");
const devVarsPath = resolve(root, ".dev.vars");

function loadEnv() {
  if (process.env.DATABASE_POOLED_URL?.trim() || process.env.DATABASE_URL?.trim()) return;
  if (existsSync(envPath)) dotenv.config({ path: envPath });
  if (existsSync(localPath)) dotenv.config({ path: localPath, override: true });
}

/** @returns {void} */
export function writeDevVarsFromEnv() {
  loadEnv();

  const pooled = process.env.DATABASE_POOLED_URL?.trim();
  const direct = process.env.DATABASE_URL?.trim();
  const databaseUrl = pooled || (direct && looksLikeDbUrl(direct) ? direct : null);

  if (!databaseUrl) {
    console.error(
      "Faltan DATABASE_POOLED_URL / DATABASE_URL. Usá: pnpm dev:auth (op run + 1Password).",
    );
    process.exit(1);
  }

  const jwtSecret = process.env.SUPABASE_JWT_SECRET?.trim();
  const viteUrl = process.env.VITE_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim();
  const viteKey =
    process.env.VITE_SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_ANON_KEY?.trim();

  const lines = [
    "# Generado por prepare-local-auth — no editar (1Password es la fuente de verdad).",
    `DATABASE_URL=${quote(databaseUrl)}`,
    `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=${quote(databaseUrl)}`,
  ];

  if (jwtSecret) {
    lines.push(`SUPABASE_JWT_SECRET=${quote(jwtSecret)}`);
  } else {
    console.warn("Aviso: sin SUPABASE_JWT_SECRET; el Worker usará solo JWKS si hay token ES256.");
  }

  const firmaKey = process.env.FIRMA_API_KEY?.trim() || readDevVar(devVarsPath, "FIRMA_API_KEY");
  const firmaWebhook =
    process.env.FIRMA_WEBHOOK_SECRET?.trim() || readDevVar(devVarsPath, "FIRMA_WEBHOOK_SECRET");
  if (firmaKey) lines.push(`FIRMA_API_KEY=${quote(firmaKey)}`);
  if (firmaWebhook) lines.push(`FIRMA_WEBHOOK_SECRET=${quote(firmaWebhook)}`);

  const geminiKey = process.env.GEMINI_API_KEY?.trim() || readDevVar(devVarsPath, "GEMINI_API_KEY");
  if (geminiKey) lines.push(`GEMINI_API_KEY=${quote(geminiKey)}`);

  writeFileSync(devVarsPath, lines.join("\n") + "\n", "utf8");
  console.log("Escrito:", devVarsPath);

  if (!viteUrl || !viteKey) {
    console.error("Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (1Password rent-worker local).");
    process.exit(1);
  }
}

function looksLikeDbUrl(value) {
  return /^postgres(ql)?:\/\//i.test(value);
}

function quote(value) {
  if (/[\s#"']/.test(value)) return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return value;
}

function readDevVar(path, key) {
  if (!existsSync(path)) return "";
  const line = readFileSync(path, "utf8")
    .split("\n")
    .find((row) => row.startsWith(`${key}=`));
  if (!line) return "";
  const raw = line.slice(key.length + 1).trim();
  if (raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
  return raw;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(dirname(fileURLToPath(import.meta.url)), "prepare-local-auth.mjs");
if (isMain) writeDevVarsFromEnv();
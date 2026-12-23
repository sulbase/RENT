/**
 * Ejecuta un comando con secretos de 1Password (sin escribir .env).
 * Uso: node scripts/op-run.mjs -- pnpm exec drizzle-kit migrate
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envOp = resolve(root, ".env.op");

const sep = process.argv.indexOf("--");
if (sep === -1 || sep === process.argv.length - 1) {
  console.error("Uso: node scripts/op-run.mjs -- <comando> [args…]");
  process.exit(1);
}

if (!existsSync(envOp)) {
  console.error("Falta OpenProperty/.env.op");
  process.exit(1);
}

const cmd = process.argv.slice(sep + 1);
const child = spawnSync("op", ["run", "--env-file", envOp, "--", ...cmd], {
  cwd: root,
  stdio: "inherit",
  shell: false,
  env: process.env,
});

process.exit(child.status ?? 1);
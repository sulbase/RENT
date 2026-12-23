/**
 * Arranque local con secretos ya en process.env (vía `op run --env-file=.env.op`).
 */
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeDevVarsFromEnv } from "./prepare-local-auth.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

writeDevVarsFromEnv();

const child = spawnSync("pnpm", ["dev"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, RENT_SECRETS_FROM_OP: "1" },
});

process.exit(child.status ?? 1);
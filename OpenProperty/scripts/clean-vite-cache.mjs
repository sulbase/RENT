import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await rm(path.join(root, "node_modules", ".vite"), { recursive: true, force: true });
console.log("Caché Vite (node_modules/.vite) eliminada. Reinicia pnpm dev o pnpm dev:auth.");
/**
 * Aplica drizzle/*.sql en orden (BD local Docker).
 * Uso: DATABASE_URL=postgresql://postgres:rent@127.0.0.1:5433/rent node scripts/migrate-local-docker.mjs
 */
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL requerido");
  process.exit(1);
}

const files = readdirSync(resolve(root, "drizzle"))
  .filter((f) => /^\d+_.*\.sql$/.test(f))
  .sort();

const sql = postgres(url, { max: 1, onnotice: () => {} });

await sql.unsafe(`
  CREATE TABLE IF NOT EXISTS _local_sql_migrations (
    filename text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`);

const appliedRows = await sql.unsafe(`SELECT filename FROM _local_sql_migrations`);
const applied = new Set(appliedRows.map((row) => row.filename));

for (const file of files) {
  if (applied.has(file)) {
    console.log(`= ${file} (ya aplicada)`);
    continue;
  }
  const raw = readFileSync(resolve(root, "drizzle", file), "utf8");
  const statements = raw
    .split(/--> statement-breakpoint\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  console.log(`→ ${file} (${statements.length} statements)`);
  await sql.begin(async (tx) => {
    for (const statement of statements) {
      await tx.unsafe(statement);
    }
    await tx.unsafe(`INSERT INTO _local_sql_migrations (filename) VALUES ($1)`, [file]);
  });
}

await sql.end();
console.log("Migraciones locales aplicadas.");
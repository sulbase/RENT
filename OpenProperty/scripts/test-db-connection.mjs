import "dotenv/config";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL missing");
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
try {
  const rows = await sql`select 1 as ok`;
  console.log("DB ok:", rows[0]);
} catch (e) {
  console.error("DB error:", e.message ?? e);
  process.exit(1);
} finally {
  await sql.end();
}
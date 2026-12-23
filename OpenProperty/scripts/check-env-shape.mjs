const KEYS = [
  "DATABASE_URL",
  "DATABASE_POOLED_URL",
  "SUPABASE_ANON_KEY",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "SUPABASE_JWT_SECRET",
  "VITE_AUTH_REDIRECT_URL",
];

for (const key of KEYS) {
  const v = process.env[key];
  if (v === undefined || v === "") {
    console.log(`${key}: (missing)`);
    continue;
  }
  if (key.startsWith("DATABASE")) {
    try {
      const u = new URL(v);
      console.log(
        `${key}: user=${u.username} passLen=${u.password.length} host=${u.hostname} port=${u.port} db=${u.pathname.slice(1)} len=${v.length}`,
      );
    } catch {
      console.log(`${key}: len=${v.length} prefix=${JSON.stringify(v.slice(0, 30))} (invalid URL)`);
    }
    continue;
  }
  console.log(`${key}: len=${v.length} prefix=${JSON.stringify(v.slice(0, 20))}`);
}
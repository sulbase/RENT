/**
 * Local only: Supabase Admin user + org/membership in Docker Postgres.
 * Usage (password solo en env, no en el repo):
 *   $env:LOCAL_BOOTSTRAP_PASSWORD='…'; node scripts/op-run.mjs -- node scripts/create-local-user.mjs sistemas@sulbase.com
 */
import postgres from "postgres";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const password = process.env.LOCAL_BOOTSTRAP_PASSWORD?.trim();
const orgName = (process.env.LOCAL_BOOTSTRAP_ORG_NAME ?? "Sulbase").trim();
const orgSlug = (process.env.LOCAL_BOOTSTRAP_ORG_SLUG ?? "sulbase").trim();

const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, "");
const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const databaseUrl = process.env.DATABASE_URL?.trim();

if (!email || !email.includes("@")) {
  console.error("Uso: node scripts/create-local-user.mjs <email>");
  process.exit(1);
}
if (!password || password.length < 8) {
  console.error("Define LOCAL_BOOTSTRAP_PASSWORD (mín. 8 caracteres) en el entorno.");
  process.exit(1);
}
if (!supabaseUrl || !serviceRole) {
  console.error("Faltan VITE_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (op run + .env.op).");
  process.exit(1);
}
if (!databaseUrl) {
  console.error("Falta DATABASE_URL (Postgres local).");
  process.exit(1);
}

const authHeaders = {
  Authorization: `Bearer ${serviceRole}`,
  apikey: serviceRole,
  "Content-Type": "application/json",
};

async function findUserByEmail() {
  const url = new URL(`${supabaseUrl}/auth/v1/admin/users`);
  url.searchParams.set("page", "1");
  url.searchParams.set("per_page", "200");
  const res = await fetch(url, { headers: authHeaders });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`List users failed (${res.status}): ${body}`);
  }
  const data = await res.json();
  const users = data.users ?? data;
  if (!Array.isArray(users)) return null;
  return users.find((u) => (u.email ?? "").toLowerCase() === email) ?? null;
}

async function createAuthUser() {
  const res = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
    }),
  });
  if (res.ok) {
    return res.json();
  }
  const body = await res.text();
  if (res.status === 422 || body.toLowerCase().includes("already")) {
    const existing = await findUserByEmail();
    if (!existing?.id) {
      throw new Error(`Usuario ya existe pero no se pudo resolver id: ${body}`);
    }
    const patch = await fetch(`${supabaseUrl}/auth/v1/admin/users/${existing.id}`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ password, email_confirm: true }),
    });
    if (!patch.ok) {
      throw new Error(`Actualizar usuario (${patch.status}): ${await patch.text()}`);
    }
    console.log("Usuario Auth ya existía; contraseña actualizada.");
    return patch.json();
  }
  throw new Error(`Crear usuario (${res.status}): ${body}`);
}

const sql = postgres(databaseUrl, { max: 1 });

try {
  const user = await createAuthUser();
  const userId = user.id ?? user.user?.id;
  if (!userId) throw new Error("Respuesta sin user id");

  const host = new URL(databaseUrl).hostname;
  const port = new URL(databaseUrl).port;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`DATABASE_URL debe ser local (127.0.0.1); recibido host ${host}:${port}`);
  }

  const existingMembership = await sql`
    SELECT m.organization_id, o.slug, o.name
    FROM memberships m
    JOIN organizations o ON o.id = m.organization_id
  WHERE m.user_id = ${userId}::uuid
    LIMIT 1
  `;

  let orgId;
  let slug = orgSlug;
  if (existingMembership[0]) {
    orgId = existingMembership[0].organization_id;
    slug = existingMembership[0].slug;
    console.log("Membership existente:", existingMembership[0].name, `(${slug})`);
  } else {
    let attempt = 0;
    let inserted = null;
    while (attempt < 5) {
      const candidate = attempt === 0 ? slug : `${orgSlug}-${attempt}`;
      try {
        const rows = await sql`
          INSERT INTO organizations (name, slug)
          VALUES (${orgName}, ${candidate})
          RETURNING id, slug
        `;
        inserted = rows[0];
        slug = inserted.slug;
        break;
      } catch (e) {
        if (String(e).includes("unique") || String(e).includes("duplicate")) {
          attempt += 1;
          continue;
        }
        throw e;
      }
    }
    if (!inserted) throw new Error("No se pudo crear organización (slug en uso)");
    orgId = inserted.id;
    await sql`
      INSERT INTO memberships (organization_id, user_id, role)
      VALUES (${orgId}::uuid, ${userId}::uuid, 'owner')
    `;
    console.log("Organización creada:", orgName, `(${slug})`);
  }

  console.log("Listo.");
  console.log("  email:", email);
  console.log("  user_id:", userId);
  console.log("  organization_id:", orgId);
  console.log("  Login: http://localhost:5173/app");
} finally {
  await sql.end();
}
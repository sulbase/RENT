import type { Sql } from "../db";

let authUsersAvailable: boolean | undefined;

/** True when Postgres has Supabase `auth.users` (hosted DB). Local Docker has only `public`. */
export async function hasAuthUsersSchema(sql: Sql): Promise<boolean> {
  if (authUsersAvailable !== undefined) return authUsersAvailable;
  try {
    const rows = await sql.unsafe<{ ok: boolean }[]>(
      `SELECT to_regclass('auth.users') IS NOT NULL AS ok`,
    );
    authUsersAvailable = Boolean(rows[0]?.ok);
  } catch {
    authUsersAvailable = false;
  }
  return authUsersAvailable;
}

/** Vitest can reset between cases that mock schema presence. */
export function resetAuthUsersSchemaCacheForTests(): void {
  authUsersAvailable = undefined;
}

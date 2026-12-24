import { deleteR2Keys } from "../documents/storage";
import { createDbHandle, type Sql } from "../db";
import type { WorkerBindings } from "../env";
import { RENT_DEFAULT_TIMEZONE } from "../../shared/locale-ec";
import { clampRentDueDay } from "../../shared/rent-due-day";
import { parkingChargeAmount } from "../../shared/parking-charge";
import { generateMailboxAlerts } from "./alerts";
import { generateLateNotices } from "./late-notice";

function currentEcuadorPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: RENT_DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? String(now.getUTCFullYear());
  const month =
    parts.find((p) => p.type === "month")?.value ?? String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/** Idempotent daily generation of rent, parking, and late-fee charges for the current period. */
async function generateScheduledCharges(sql: Sql, period: string): Promise<number> {
  const [year, month] = period.split("-").map(Number);
  const periodStart = `${period}-01`;
  const periodEnd = `${period}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`;

  const leases = await sql.unsafe<
    {
      organization_id: string;
      id: string;
      monthly_rent: string;
      rent_due_day: number;
      start_date: string;
      end_date: string;
      vehicle_monthly_fee: string;
      vehicle_count: number;
    }[]
  >(
    `SELECT l.organization_id, l.id, l.monthly_rent, l.rent_due_day,
            l.start_date::text, l.end_date::text, l.vehicle_monthly_fee,
            LEAST(3, (
              SELECT COUNT(*) FROM tenant_vehicles v
              WHERE v.organization_id = l.organization_id AND v.lease_id = l.id
            ))::int AS vehicle_count
     FROM leases l
     JOIN organizations o ON o.id = l.organization_id
     WHERE l.status = 'active'
       AND o.deletion_scheduled_for IS NULL`,
  );

  let created = 0;
  for (const l of leases) {
    if (l.end_date < periodStart || l.start_date > periodEnd) continue;
    const day = String(clampRentDueDay(l.rent_due_day)).padStart(2, "0");
    const dueDate = `${period}-${day}`;
    const rent = await sql.unsafe(
      `INSERT INTO rent_charges (organization_id, lease_id, period, due_date, amount, kind)
       VALUES ($1, $2, $3, $4, $5, 'rent')
       ON CONFLICT (lease_id, period, kind) DO NOTHING`,
      [l.organization_id, l.id, period, dueDate, l.monthly_rent],
    );
    created += rent.count ?? 0;

    const parking = parkingChargeAmount(Number(l.vehicle_monthly_fee), Number(l.vehicle_count));
    if (parking > 0) {
      const parked = await sql.unsafe(
        `INSERT INTO rent_charges (organization_id, lease_id, period, due_date, amount, kind, notes)
         VALUES ($1, $2, $3, $4, $5, 'parking', $6)
         ON CONFLICT (lease_id, period, kind) DO NOTHING`,
        [
          l.organization_id,
          l.id,
          period,
          dueDate,
          parking.toFixed(2),
          `${Number(l.vehicle_count)} vehículo(s)`,
        ],
      );
      created += parked.count ?? 0;
    }
  }

  const lateFees = await sql.unsafe(
    `INSERT INTO rent_charges (organization_id, lease_id, period, due_date, amount, kind, notes)
     SELECT
       c.organization_id,
       c.lease_id,
       c.period,
       (c.due_date + COALESCE(l.late_fee_grace_days, 0) + 1),
       l.late_fee,
       'late_fee',
       'Multa por retraso'
     FROM rent_charges c
     JOIN leases l ON l.id = c.lease_id AND l.organization_id = c.organization_id
     JOIN organizations o ON o.id = c.organization_id
     WHERE c.period = $1
       AND c.kind = 'rent'
       AND c.status IN ('open', 'partial', 'overdue')
       AND l.status = 'active'
       AND o.deletion_scheduled_for IS NULL
       AND l.late_fee > 0
       AND CURRENT_DATE > (c.due_date + COALESCE(l.late_fee_grace_days, 0))
     ON CONFLICT (lease_id, period, kind) DO NOTHING`,
    [period],
  );
  created += lateFees.count ?? 0;

  await sql.unsafe(
    `UPDATE rent_charges
     SET status = 'overdue'
     WHERE status IN ('open', 'partial')
       AND due_date < CURRENT_DATE`,
  );

  return created;
}

async function deleteSupabaseAuthUser(env: WorkerBindings, userId: string): Promise<void> {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return;
  const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
    },
  });
  if (!res.ok && res.status !== 404) {
    console.error("failed to delete auth user", userId, res.status);
  }
}

/** Processes accounts and solo organizations whose 30-day grace period has ended. */
async function processDueAccountDeletions(sql: Sql, env: WorkerBindings): Promise<number> {
  const dueOrgs = await sql.unsafe<{ id: string }[]>(
    `SELECT id FROM organizations
     WHERE deletion_scheduled_for IS NOT NULL AND deletion_scheduled_for <= now()`,
  );
  for (const org of dueOrgs) {
    const docs = await sql.unsafe<{ r2_key: string }[]>(
      `SELECT r2_key FROM documents WHERE organization_id = $1::uuid`,
      [org.id],
    );
    await deleteR2Keys(
      env,
      docs.map((d) => d.r2_key),
    );
    await sql.unsafe(`DELETE FROM organizations WHERE id = $1::uuid`, [org.id]);
  }

  const dueUsers = await sql.unsafe<{ user_id: string; kind: string }[]>(
    `SELECT user_id, kind FROM account_deletion_requests
     WHERE canceled_at IS NULL AND scheduled_for <= now()`,
  );
  for (const req of dueUsers) {
    if (req.kind === "portal_tenant") {
      await sql.unsafe(`UPDATE tenants SET user_id = NULL WHERE user_id = $1::uuid`, [req.user_id]);
    } else {
      await sql.unsafe(`DELETE FROM memberships WHERE user_id = $1::uuid`, [req.user_id]);
    }
    await deleteSupabaseAuthUser(env, req.user_id);
    await sql.unsafe(`DELETE FROM account_deletion_requests WHERE user_id = $1::uuid`, [
      req.user_id,
    ]);
  }

  return dueUsers.length;
}

/** Cron entry. Awaited by the scheduled handler so a failure is visible on the trigger. */
export async function runScheduledAlerts(env: WorkerBindings): Promise<void> {
  const handle = createDbHandle(env);
  try {
    const deletedAccounts = await processDueAccountDeletions(handle.sql, env);
    const period = currentEcuadorPeriod();
    const chargesCreated = await generateScheduledCharges(handle.sql, period);
    const summary = await generateMailboxAlerts(handle.sql);
    const lateNotices = await generateLateNotices(handle.sql);
    console.log(
      JSON.stringify({
        msg: "scheduled run",
        period,
        deletedAccounts,
        chargesCreated,
        ...summary,
        lateNotices,
      }),
    );
  } finally {
    await handle.close();
  }
}

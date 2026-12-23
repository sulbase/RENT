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
     WHERE l.status = 'active'`,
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
     WHERE c.period = $1
       AND c.kind = 'rent'
       AND c.status IN ('open', 'partial', 'overdue')
       AND l.status = 'active'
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

/** Cron entry. Awaited by the scheduled handler so a failure is visible on the trigger. */
export async function runScheduledAlerts(env: WorkerBindings): Promise<void> {
  const handle = createDbHandle(env);
  try {
    const period = currentEcuadorPeriod();
    const chargesCreated = await generateScheduledCharges(handle.sql, period);
    const summary = await generateMailboxAlerts(handle.sql);
    const lateNotices = await generateLateNotices(handle.sql);
    console.log(
      JSON.stringify({ msg: "scheduled run", period, chargesCreated, ...summary, lateNotices }),
    );
  } finally {
    await handle.close();
  }
}

import type { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { allowedPropertyIds } from "../auth/property-scope";
import { orgId, query, type SqlParam } from "../pg";
import { periodSchema } from "../schemas/common";
import { parseQuery } from "../validation";

const ReportsQuery = z.object({
  period: periodSchema.optional(),
  property_id: z.string().uuid().optional(),
  expiring_days: z.coerce.number().int().min(7).max(365).optional(),
});

export function mountReportsRoutes(app: Hono<AppEnv>) {
  app.get("/api/reports/summary", async (c) => {
    const q = parseQuery(c, ReportsQuery);
    if (!q.ok) return c.json({ error: q.error }, 400);
    const o = orgId(c);
    const allowed = await allowedPropertyIds(c);
    if (allowed !== null && allowed.length === 0) {
      return c.json({
        income: {
          billed: 0,
          collected: 0,
          pending: 0,
          overdue: 0,
          waived: 0,
          by_kind: { rent: 0, parking: 0, late_fee: 0 },
          rows: [],
        },
        delinquency: [],
        occupancy: {
          total: 0,
          occupied: 0,
          vacant: 0,
          turnover: 0,
          unavailable: 0,
          occupancy_rate: 0,
          potential_lost_rent: 0,
        },
        expiring_leases: [],
      });
    }
    const period = q.data.period;
    const propertyId = q.data.property_id;
    if (propertyId && allowed !== null && !allowed.includes(propertyId)) {
      return c.json({ error: "No tienes acceso a esta propiedad" }, 403);
    }
    const expiringDays = q.data.expiring_days ?? 120;

    const chargeFilters: string[] = [];
    const chargeParams: SqlParam[] = [o];
    let idx = 2;
    if (allowed !== null) {
      chargeFilters.push(`p.id = ANY($${idx++}::uuid[])`);
      chargeParams.push(allowed);
    }
    if (period) {
      chargeFilters.push(`c.period = $${idx++}`);
      chargeParams.push(period);
    }
    if (propertyId) {
      chargeFilters.push(`p.id = $${idx++}`);
      chargeParams.push(propertyId);
    }
    const chargeWhere = chargeFilters.length ? `AND ${chargeFilters.join(" AND ")}` : "";

    const chargeRows = await query<{
      id: string;
      period: string;
      kind: string;
      status: string;
      due_date: string;
      amount: string;
      amount_paid: string;
      property_name: string | null;
      unit_name: string | null;
      tenant_first_name: string | null;
      tenant_last_name: string | null;
    }>(
      c,
      `SELECT c.id, c.period, c.kind, c.status, c.due_date::text,
              c.amount::text, c.amount_paid::text,
              p.name AS property_name, u.name AS unit_name,
              t.first_name AS tenant_first_name, t.last_name AS tenant_last_name
       FROM rent_charges c
       LEFT JOIN leases l ON l.id = c.lease_id AND l.organization_id = c.organization_id
       LEFT JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       LEFT JOIN properties p ON p.id = u.property_id AND p.organization_id = u.organization_id
       LEFT JOIN tenants t ON t.id = l.primary_tenant_id AND t.organization_id = l.organization_id
       WHERE c.organization_id = $1 ${chargeWhere}
       ORDER BY c.period DESC, c.due_date ASC`,
      chargeParams,
    );

    let billed = 0;
    let collected = 0;
    let pending = 0;
    let overdue = 0;
    let waived = 0;
    const byKind = { rent: 0, parking: 0, late_fee: 0 };

    const incomeRows = chargeRows.map((r) => {
      const amount = Number(r.amount ?? 0);
      const paid = Number(r.amount_paid ?? 0);
      const balance = Math.max(0, amount - paid);
      if (r.status === "waived") {
        waived += amount;
      } else {
        billed += amount;
        collected += paid;
        pending += balance;
        if (r.status === "overdue") overdue += balance;
        if (r.kind === "parking") byKind.parking += amount;
        else if (r.kind === "late_fee") byKind.late_fee += amount;
        else byKind.rent += amount;
      }
      return {
        id: r.id,
        period: r.period,
        kind: r.kind,
        status: r.status,
        due_date: r.due_date,
        amount,
        amount_paid: paid,
        balance,
        property_name: r.property_name ?? "—",
        unit_name: r.unit_name ?? "—",
        tenant_name: [r.tenant_first_name, r.tenant_last_name].filter(Boolean).join(" ") || "—",
      };
    });

    const delinquencyParams: SqlParam[] = [o];
    const delinquencyProp = propertyId ? `AND p.id = $2` : "";
    if (propertyId) delinquencyParams.push(propertyId);
    const delinquency = await query<{
      id: string;
      period: string;
      kind: string;
      due_date: string;
      balance: string;
      days_overdue: number;
      property_name: string | null;
      unit_name: string | null;
      tenant_first_name: string | null;
      tenant_last_name: string | null;
    }>(
      c,
      `SELECT c.id, c.period, c.kind, c.due_date::text,
              GREATEST(0, c.amount - c.amount_paid)::text AS balance,
              GREATEST(0, (CURRENT_DATE - c.due_date))::int AS days_overdue,
              p.name AS property_name, u.name AS unit_name,
              t.first_name AS tenant_first_name, t.last_name AS tenant_last_name
       FROM rent_charges c
       LEFT JOIN leases l ON l.id = c.lease_id AND l.organization_id = c.organization_id
       LEFT JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       LEFT JOIN properties p ON p.id = u.property_id AND p.organization_id = u.organization_id
       LEFT JOIN tenants t ON t.id = l.primary_tenant_id AND t.organization_id = l.organization_id
       WHERE c.organization_id = $1
         AND c.status IN ('open', 'partial', 'overdue')
         AND c.due_date < CURRENT_DATE
         AND (c.amount - c.amount_paid) > 0
         ${delinquencyProp}
       ORDER BY days_overdue DESC, balance DESC`,
      delinquencyParams,
    );

    const occParams: SqlParam[] = [o];
    const occProp = propertyId ? `AND u.property_id = $2` : "";
    if (propertyId) occParams.push(propertyId);
    const units = await query<{ status: string; market_rent: string }>(
      c,
      `SELECT u.status, u.market_rent::text
       FROM units u
       WHERE u.organization_id = $1 ${occProp}`,
      occParams,
    );
    let occupied = 0;
    let vacant = 0;
    let turnover = 0;
    let unavailable = 0;
    let potentialLostRent = 0;
    for (const u of units) {
      if (u.status === "occupied") occupied++;
      else if (u.status === "vacant") {
        vacant++;
        potentialLostRent += Number(u.market_rent ?? 0);
      } else if (u.status === "turnover") {
        turnover++;
        potentialLostRent += Number(u.market_rent ?? 0);
      } else unavailable++;
    }
    const rentable = occupied + vacant + turnover;
    const occupancyRate = rentable > 0 ? Math.round((occupied / rentable) * 1000) / 10 : 0;

    const expParams: SqlParam[] = [o, expiringDays];
    const expProp = propertyId ? `AND u.property_id = $3` : "";
    if (propertyId) expParams.push(propertyId);
    const expiring = await query<{
      id: string;
      end_date: string;
      monthly_rent: string;
      days_left: number;
      property_name: string | null;
      unit_name: string | null;
      tenant_first_name: string | null;
      tenant_last_name: string | null;
    }>(
      c,
      `SELECT l.id, l.end_date::text, l.monthly_rent::text,
              (l.end_date - CURRENT_DATE)::int AS days_left,
              p.name AS property_name, u.name AS unit_name,
              t.first_name AS tenant_first_name, t.last_name AS tenant_last_name
       FROM leases l
       LEFT JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       LEFT JOIN properties p ON p.id = u.property_id AND p.organization_id = u.organization_id
       LEFT JOIN tenants t ON t.id = l.primary_tenant_id AND t.organization_id = l.organization_id
       WHERE l.organization_id = $1
         AND l.status = 'active'
         AND l.end_date <= CURRENT_DATE + ($2::int * interval '1 day')
         ${expProp}
       ORDER BY l.end_date ASC`,
      expParams,
    );

    return c.json({
      income: {
        billed: Math.round(billed * 100) / 100,
        collected: Math.round(collected * 100) / 100,
        pending: Math.round(pending * 100) / 100,
        overdue: Math.round(overdue * 100) / 100,
        waived: Math.round(waived * 100) / 100,
        by_kind: {
          rent: Math.round(byKind.rent * 100) / 100,
          parking: Math.round(byKind.parking * 100) / 100,
          late_fee: Math.round(byKind.late_fee * 100) / 100,
        },
        rows: incomeRows,
      },
      delinquency: delinquency.map((r) => ({
        id: r.id,
        period: r.period,
        kind: r.kind,
        due_date: r.due_date,
        balance: Number(r.balance ?? 0),
        days_overdue: r.days_overdue,
        property_name: r.property_name ?? "—",
        unit_name: r.unit_name ?? "—",
        tenant_name: [r.tenant_first_name, r.tenant_last_name].filter(Boolean).join(" ") || "—",
      })),
      occupancy: {
        total: units.length,
        occupied,
        vacant,
        turnover,
        unavailable,
        occupancy_rate: occupancyRate,
        potential_lost_rent: Math.round(potentialLostRent * 100) / 100,
      },
      expiring_leases: expiring.map((r) => ({
        id: r.id,
        end_date: r.end_date,
        monthly_rent: Number(r.monthly_rent ?? 0),
        days_left: r.days_left,
        property_name: r.property_name ?? "—",
        unit_name: r.unit_name ?? "—",
        tenant_name: [r.tenant_first_name, r.tenant_last_name].filter(Boolean).join(" ") || "—",
      })),
    });
  });
}

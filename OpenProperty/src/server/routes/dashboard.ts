import type { Hono } from "hono";
import type { AppEnv } from "../env";
import { allowedPropertyIds } from "../auth/property-scope";
import { get, normalizeRows, orgId, query, type SqlParam } from "../pg";

export function mountDashboardRoutes(app: Hono<AppEnv>) {
  app.get("/api/dashboard/summary", async (c) => {
    const today = new Date().toISOString().slice(0, 10);
    const periodNow = today.slice(0, 7);
    const [curYear, curMonth] = periodNow.split("-").map(Number);
    const lastPeriods: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(curYear, curMonth - 1 - i, 1));
      lastPeriods.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    }
    const prevPeriod = lastPeriods[lastPeriods.length - 2] ?? periodNow;
    const monthFmt = new Intl.DateTimeFormat("es-EC", { month: "short", timeZone: "UTC" });
    const o = orgId(c);
    const allowed = await allowedPropertyIds(c);

    if (allowed !== null && allowed.length === 0) {
      return c.json({
        period: periodNow,
        properties: 0,
        units: 0,
        occupied: 0,
        vacant: 0,
        turnover: 0,
        unavailable: 0,
        occupancy_rate: 0,
        active_leases: 0,
        upcoming_move_outs: 0,
        month_outstanding: 0,
        month_collected: 0,
        prev_month_collected: 0,
        prev_month_outstanding: 0,
        monthly_revenue: lastPeriods.map((period) => {
          const [y, m] = period.split("-").map(Number);
          return {
            period,
            label: monthFmt.format(new Date(Date.UTC(y, m - 1, 1))).replace(/\./g, ""),
            billed: 0,
            collected: 0,
          };
        }),
        overdue_total: 0,
        overdue_count: 0,
        open_work_orders: 0,
        urgent_work_orders: 0,
        recent_work_orders: [],
        upcoming_expirations: [],
      });
    }

    const scoped = allowed !== null;
    const propFilter = scoped ? "AND id = ANY($2::uuid[])" : "";
    const unitPropFilter = scoped ? "AND property_id = ANY($2::uuid[])" : "";
    const leasePropFilter = scoped
      ? "AND EXISTS (SELECT 1 FROM units u WHERE u.id = leases.unit_id AND u.organization_id = leases.organization_id AND u.property_id = ANY($2::uuid[]))"
      : "";
    const chargePropFilter = (idx: number) =>
      scoped
        ? `AND EXISTS (SELECT 1 FROM leases l JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id WHERE l.id = rent_charges.lease_id AND l.organization_id = rent_charges.organization_id AND u.property_id = ANY($${idx}::uuid[]))`
        : "";
    const baseParams: SqlParam[] = scoped ? [o, allowed] : [o];
    const chargePeriodParams = (p: string): SqlParam[] => (scoped ? [o, p, allowed] : [o, p]);
    const seriesParams: SqlParam[] = scoped ? [o, lastPeriods, allowed] : [o, lastPeriods];

    const safeGet = <T>(sql: string, params: SqlParam[] = [], fallback: T) =>
      get<T>(c, sql, params)
        .catch(() => fallback as T | undefined)
        .then((v) => v ?? fallback);
    const safeQuery = <T>(sql: string, params: SqlParam[] = []): Promise<T[]> =>
      query<T>(c, sql, params).catch(() => [] as T[]);

    const [
      propertyCount,
      unitCount,
      occupiedCount,
      vacantCount,
      turnoverCount,
      unavailableCount,
      activeLeases,
      upcomingMoveOuts,
      monthOutstanding,
      monthCollected,
      prevMonthCollected,
      prevMonthOutstanding,
      overdueRow,
      openWorkOrders,
      urgentWorkOrders,
      recentWorkOrders,
      upcomingExpirations,
      monthlySeries,
    ] = await Promise.all([
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM properties WHERE organization_id = $1 ${propFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM units WHERE organization_id = $1 ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM units WHERE organization_id = $1 AND status = 'occupied' ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM units WHERE organization_id = $1 AND status = 'vacant' ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM units WHERE organization_id = $1 AND status = 'turnover' ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM units WHERE organization_id = $1 AND status = 'unavailable' ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM leases WHERE organization_id = $1 AND status = 'active' ${leasePropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM leases WHERE organization_id = $1 AND status = 'active' AND end_date <= CURRENT_DATE + interval '30 days' ${leasePropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ total: string }>(
        `SELECT COALESCE(SUM(amount - amount_paid), 0) as total FROM rent_charges WHERE organization_id = $1 AND period = $2 AND status != 'waived' ${chargePropFilter(3)}`,
        chargePeriodParams(periodNow),
        { total: "0" },
      ),
      safeGet<{ total: string }>(
        `SELECT COALESCE(SUM(amount_paid), 0) as total FROM rent_charges WHERE organization_id = $1 AND period = $2 ${chargePropFilter(3)}`,
        chargePeriodParams(periodNow),
        { total: "0" },
      ),
      safeGet<{ total: string }>(
        `SELECT COALESCE(SUM(amount_paid), 0) as total FROM rent_charges WHERE organization_id = $1 AND period = $2 ${chargePropFilter(3)}`,
        chargePeriodParams(prevPeriod),
        { total: "0" },
      ),
      safeGet<{ total: string }>(
        `SELECT COALESCE(SUM(amount - amount_paid), 0) as total FROM rent_charges WHERE organization_id = $1 AND period = $2 AND status != 'waived' ${chargePropFilter(3)}`,
        chargePeriodParams(prevPeriod),
        { total: "0" },
      ),
      safeGet<{ total: string; n: number }>(
        `SELECT COALESCE(SUM(amount - amount_paid), 0) as total, COUNT(*)::int as n FROM rent_charges WHERE organization_id = $1 AND due_date < CURRENT_DATE AND amount_paid < amount AND status != 'waived' ${chargePropFilter(2)}`,
        baseParams,
        { total: "0", n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM work_orders WHERE organization_id = $1 AND status NOT IN ('completed', 'cancelled') ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeGet<{ n: number }>(
        `SELECT COUNT(*)::int as n FROM work_orders WHERE organization_id = $1 AND priority = 'urgent' AND status NOT IN ('completed', 'cancelled') ${unitPropFilter}`,
        baseParams,
        { n: 0 },
      ),
      safeQuery<{
        id: string;
        title: string;
        priority: string;
        status: string;
        property_name: string | null;
        unit_name: string | null;
        created_at: string;
      }>(
        `SELECT w.id, w.title, w.priority, w.status, p.name as property_name, u.name as unit_name, w.created_at
       FROM work_orders w
       LEFT JOIN properties p ON p.id = w.property_id AND p.organization_id = w.organization_id
       LEFT JOIN units u ON u.id = w.unit_id AND u.organization_id = w.organization_id
       WHERE w.organization_id = $1 AND w.status NOT IN ('completed', 'cancelled') ${scoped ? "AND w.property_id = ANY($2::uuid[])" : ""}
       ORDER BY CASE w.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, w.created_at DESC
       LIMIT 6`,
        baseParams,
      ),
      safeQuery<{
        id: string;
        end_date: string;
        tenant_first_name: string | null;
        tenant_last_name: string | null;
        unit_name: string | null;
        property_name: string | null;
      }>(
        `SELECT l.id, l.end_date::text,
         t.first_name as tenant_first_name, t.last_name as tenant_last_name,
         u.name as unit_name, p.name as property_name
       FROM leases l
       LEFT JOIN tenants t ON t.id = l.primary_tenant_id AND t.organization_id = l.organization_id
       LEFT JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       LEFT JOIN properties p ON p.id = u.property_id AND p.organization_id = u.organization_id
       WHERE l.organization_id = $1 AND l.status = 'active' AND l.end_date <= CURRENT_DATE + interval '120 days' ${scoped ? "AND u.property_id = ANY($2::uuid[])" : ""}
       ORDER BY l.end_date ASC LIMIT 6`,
        baseParams,
      ),
      safeQuery<{ period: string; billed: string; collected: string }>(
        `SELECT period,
                COALESCE(SUM(CASE WHEN status != 'waived' THEN amount ELSE 0 END), 0)::text AS billed,
                COALESCE(SUM(amount_paid), 0)::text AS collected
         FROM rent_charges
         WHERE organization_id = $1 AND period = ANY($2::text[]) ${chargePropFilter(3)}
         GROUP BY period`,
        seriesParams,
      ),
    ]);

    const seriesMap = new Map(monthlySeries.map((row) => [row.period, row]));
    const monthlyRevenue = lastPeriods.map((period) => {
      const [y, m] = period.split("-").map(Number);
      const label = monthFmt.format(new Date(Date.UTC(y, m - 1, 1))).replace(/\./g, "");
      const row = seriesMap.get(period);
      return {
        period,
        label,
        billed: Number(row?.billed ?? 0),
        collected: Number(row?.collected ?? 0),
      };
    });

    return c.json({
      period: periodNow,
      properties: propertyCount.n,
      units: unitCount.n,
      occupied: occupiedCount.n,
      vacant: vacantCount.n,
      turnover: turnoverCount.n,
      unavailable: unavailableCount.n,
      occupancy_rate: unitCount.n ? Math.round((occupiedCount.n / unitCount.n) * 100) : 0,
      active_leases: activeLeases.n,
      upcoming_move_outs: upcomingMoveOuts.n,
      month_outstanding: Number(monthOutstanding.total),
      month_collected: Number(monthCollected.total),
      prev_month_collected: Number(prevMonthCollected.total),
      prev_month_outstanding: Number(prevMonthOutstanding.total),
      monthly_revenue: monthlyRevenue,
      overdue_total: Number(overdueRow.total),
      overdue_count: overdueRow.n,
      open_work_orders: openWorkOrders.n,
      urgent_work_orders: urgentWorkOrders.n,
      recent_work_orders: normalizeRows(recentWorkOrders),
      upcoming_expirations: normalizeRows(upcomingExpirations),
    });
  });
}

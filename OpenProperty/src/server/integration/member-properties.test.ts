import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { Sql } from "../db";
import type { AppEnv } from "../env";
import type { MembershipRole } from "../auth/roles";
import { mountPropertiesRoutes } from "../routes/properties";
import { mountDashboardRoutes } from "../routes/dashboard";

const ORG_ID = "00000000-0000-4000-8000-000000000001";
const USER_STAFF = "00000000-0000-4000-8000-000000000010";
const PROP_A = "00000000-0000-4000-8000-000000000101";
const PROP_B = "00000000-0000-4000-8000-000000000102";

function buildApp(role: MembershipRole, assignedProperties: string[]) {
  const app = new Hono<AppEnv>();
  const sql = {
    unsafe: async (text: string, params: unknown[] = []) => {
      if (text.includes("FROM member_properties")) {
        return assignedProperties.map((property_id) => ({ property_id }));
      }
      if (text.includes("FROM properties p WHERE p.organization_id = $1")) {
        const all = [
          { id: PROP_A, organization_id: ORG_ID, name: "Prop A", unit_count: 1, occupied_count: 0 },
          { id: PROP_B, organization_id: ORG_ID, name: "Prop B", unit_count: 1, occupied_count: 0 },
        ];
        if (text.includes("ANY($2::uuid[])")) {
          const ids = params[1] as string[];
          return all.filter((p) => ids.includes(p.id));
        }
        return all;
      }
      if (text.includes("SELECT * FROM properties WHERE id = $1")) {
        const id = params[0] as string;
        if (id === PROP_A) return [{ id: PROP_A, organization_id: ORG_ID, name: "Prop A" }];
        if (id === PROP_B) return [{ id: PROP_B, organization_id: ORG_ID, name: "Prop B" }];
        return [];
      }
      return [];
    },
  } as unknown as Sql;

  app.use("*", async (c, next) => {
    c.set("sql", sql);
    c.set("orgId", ORG_ID);
    c.set("userId", USER_STAFF);
    c.set("role", role);
    c.set("portalTenantId", null);
    await next();
  });
  mountPropertiesRoutes(app);
  mountDashboardRoutes(app);
  return app;
}

describe("member_properties scoping", () => {
  it("gives owner full access to all properties", async () => {
    const app = buildApp("owner", []);
    const res = await app.request("/api/properties");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { properties: Array<{ id: string }> };
    expect(body.properties.map((p) => p.id)).toEqual([PROP_A, PROP_B]);
  });

  it("restricts staff to only assigned properties", async () => {
    const app = buildApp("staff", [PROP_A]);
    const listRes = await app.request("/api/properties");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { properties: Array<{ id: string }> };
    expect(listBody.properties.map((p) => p.id)).toEqual([PROP_A]);

    const okRes = await app.request(`/api/properties/${PROP_A}`);
    expect(okRes.status).toBe(200);

    const deniedRes = await app.request(`/api/properties/${PROP_B}`);
    expect(deniedRes.status).toBe(404);
  });

  it("returns empty list and forbids property creation for unassigned staff", async () => {
    const app = buildApp("staff", []);
    const listRes = await app.request("/api/properties");
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { properties: Array<{ id: string }> };
    expect(listBody.properties).toEqual([]);

    const createRes = await app.request("/api/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Nueva" }),
    });
    expect(createRes.status).toBe(403);
  });

  it("returns zeroed dashboard summary for unassigned staff", async () => {
    const app = buildApp("staff", []);
    const res = await app.request("/api/dashboard/summary");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      properties: number;
      units: number;
      active_leases: number;
      month_collected: number;
      overdue_total: number;
      recent_work_orders: unknown[];
      upcoming_expirations: unknown[];
      monthly_revenue: Array<{ billed: number; collected: number }>;
    };
    expect(body.properties).toBe(0);
    expect(body.units).toBe(0);
    expect(body.active_leases).toBe(0);
    expect(body.month_collected).toBe(0);
    expect(body.overdue_total).toBe(0);
    expect(body.recent_work_orders).toEqual([]);
    expect(body.upcoming_expirations).toEqual([]);
    expect(body.monthly_revenue).toHaveLength(6);
    expect(body.monthly_revenue.every((m) => m.billed === 0 && m.collected === 0)).toBe(true);
  });

  it("scopes every dashboard summary query to assigned properties for staff", async () => {
    const seenQueries: string[] = [];
    const app = new Hono<AppEnv>();
    const sql = {
      unsafe: async (text: string) => {
        if (text.includes("FROM member_properties")) {
          return [{ property_id: PROP_A }];
        }
        seenQueries.push(text);
        return [];
      },
    } as unknown as Sql;

    app.use("*", async (c, next) => {
      c.set("sql", sql);
      c.set("orgId", ORG_ID);
      c.set("userId", USER_STAFF);
      c.set("role", "staff");
      c.set("portalTenantId", null);
      await next();
    });
    mountDashboardRoutes(app);

    const res = await app.request("/api/dashboard/summary");
    expect(res.status).toBe(200);
    expect(seenQueries.length).toBeGreaterThanOrEqual(15);
    for (const q of seenQueries) {
      expect(q).toContain("::uuid[]");
    }
  });
});

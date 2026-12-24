import type { Hono } from "hono";
import type { AppEnv } from "../env";
import { insertNotification } from "../notifications/insert";
import { get, query, run } from "../pg";

const DELETION_GRACE_DAYS = 30;

type BlockingOrg = { id: string; name: string };
type DeletionRow = {
  user_id: string;
  kind: "staff" | "portal_tenant";
  requested_at: string;
  scheduled_for: string;
};

/**
 * User profile from the verified JWT plus 30-day soft-delete lifecycle.
 * Password, email and display name are changed in the browser with Supabase Auth.
 */
export function mountAccountRoutes(app: Hono<AppEnv>) {
  app.get("/api/account", (c) => {
    const userId = c.get("userId");
    if (!userId) {
      return c.json({ mode: "dev_bypass", user: null });
    }
    return c.json({
      mode: "authenticated",
      user: {
        id: userId,
        email: c.get("userEmail"),
      },
    });
  });

  app.get("/api/account/deletion-status", async (c) => {
    const userId = c.get("userId");
    if (!userId) {
      return c.json({
        pending: null,
        blocking_orgs: [],
        debt_amount: 0,
        kind: null,
      });
    }
    const pending = await get<DeletionRow>(
      c,
      `SELECT user_id, kind, requested_at::text, scheduled_for::text
       FROM account_deletion_requests
       WHERE user_id = $1::uuid AND canceled_at IS NULL`,
      [userId],
    );
    const blockingOrgs = await query<BlockingOrg>(
      c,
      `SELECT o.id, o.name
       FROM memberships m
       JOIN organizations o ON o.id = m.organization_id
       WHERE m.user_id = $1::uuid AND m.role = 'owner'
         AND (SELECT COUNT(*) FROM memberships m2 WHERE m2.organization_id = o.id AND m2.role = 'owner') = 1
         AND (SELECT COUNT(*) FROM memberships m3 WHERE m3.organization_id = o.id) > 1`,
      [userId],
    );
    const tenant = await get<{ id: string; organization_id: string }>(
      c,
      `SELECT id, organization_id FROM tenants WHERE user_id = $1::uuid LIMIT 1`,
      [userId],
    );
    let debtAmount = 0;
    if (tenant) {
      const debt = await get<{ total: string }>(
        c,
        `SELECT COALESCE(SUM(GREATEST(0, c.amount - c.amount_paid)), 0)::text AS total
         FROM rent_charges c
         JOIN leases l ON l.id = c.lease_id AND l.organization_id = c.organization_id
         WHERE c.organization_id = $1::uuid
           AND l.primary_tenant_id = $2::uuid
           AND c.status IN ('open', 'partial', 'overdue')`,
        [tenant.organization_id, tenant.id],
      );
      debtAmount = Number(debt?.total ?? 0);
    }
    return c.json({
      pending: pending ?? null,
      blocking_orgs: blockingOrgs,
      debt_amount: debtAmount,
      kind: tenant ? "portal_tenant" : "staff",
    });
  });

  app.post("/api/account/delete-request", async (c) => {
    const userId = c.get("userId");
    if (!userId) {
      return c.json({ error: "No disponible en modo local sin autenticación." }, 400);
    }
    const blockingOrgs = await query<BlockingOrg>(
      c,
      `SELECT o.id, o.name
       FROM memberships m
       JOIN organizations o ON o.id = m.organization_id
       WHERE m.user_id = $1::uuid AND m.role = 'owner'
         AND (SELECT COUNT(*) FROM memberships m2 WHERE m2.organization_id = o.id AND m2.role = 'owner') = 1
         AND (SELECT COUNT(*) FROM memberships m3 WHERE m3.organization_id = o.id) > 1`,
      [userId],
    );
    if (blockingOrgs.length > 0) {
      const names = blockingOrgs.map((o) => o.name).join(", ");
      return c.json(
        {
          error: `Transfiere primero la propiedad de: ${names}.`,
          blocking_orgs: blockingOrgs,
        },
        409,
      );
    }

    const tenant = await get<{
      id: string;
      organization_id: string;
      first_name: string;
      last_name: string;
    }>(
      c,
      `SELECT id, organization_id, first_name, last_name
       FROM tenants
       WHERE user_id = $1::uuid
       LIMIT 1`,
      [userId],
    );
    const kind = tenant ? "portal_tenant" : "staff";
    const row = await get<DeletionRow>(
      c,
      `INSERT INTO account_deletion_requests (user_id, kind, requested_at, scheduled_for, canceled_at)
       VALUES ($1::uuid, $2, now(), now() + ($3::int * interval '1 day'), NULL)
       ON CONFLICT (user_id) DO UPDATE
       SET kind = EXCLUDED.kind,
           requested_at = now(),
           scheduled_for = now() + ($3::int * interval '1 day'),
           canceled_at = NULL
       RETURNING user_id, kind, requested_at::text, scheduled_for::text`,
      [userId, kind, DELETION_GRACE_DAYS],
    );

    if (kind === "staff") {
      await run(
        c,
        `UPDATE organizations o
         SET deletion_scheduled_for = $2::timestamptz
         FROM memberships m
         WHERE m.organization_id = o.id
           AND m.user_id = $1::uuid
           AND m.role = 'owner'
           AND (SELECT COUNT(*) FROM memberships m2 WHERE m2.organization_id = o.id) = 1`,
        [userId, row?.scheduled_for ?? new Date(Date.now() + 30 * 86_400_000).toISOString()],
      );
    } else if (tenant) {
      const name = `${tenant.first_name} ${tenant.last_name}`.trim();
      await insertNotification(c.get("sql"), {
        organizationId: tenant.organization_id,
        kind: "system",
        title: `${name} solicitó eliminar su cuenta del portal`,
        body: "Su acceso al portal se desactivará en 30 días. Su contrato, deuda e historial de pagos se conservan.",
        severity: "warning",
        entityType: "tenant",
        entityId: tenant.id,
        period: row?.requested_at?.slice(0, 7) ?? new Date().toISOString().slice(0, 7),
      });
    }

    return c.json({ ok: true, pending: row });
  });

  app.post("/api/account/cancel-deletion", async (c) => {
    const userId = c.get("userId");
    if (!userId) {
      return c.json({ error: "No disponible en modo local sin autenticación." }, 400);
    }
    await run(
      c,
      `UPDATE account_deletion_requests
       SET canceled_at = now()
       WHERE user_id = $1::uuid AND canceled_at IS NULL`,
      [userId],
    );
    await run(
      c,
      `UPDATE organizations o
       SET deletion_scheduled_for = NULL
       FROM memberships m
       WHERE m.organization_id = o.id
         AND m.user_id = $1::uuid
         AND m.role = 'owner'
         AND o.deletion_scheduled_for IS NOT NULL`,
      [userId],
    );
    return c.json({ ok: true });
  });
}

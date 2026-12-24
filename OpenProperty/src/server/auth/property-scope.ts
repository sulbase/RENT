import type { Context } from "hono";
import type { AppEnv } from "../env";
import { orgId, query } from "../pg";

/**
 * Returns `null` for `owner` and `manager` (full access to all org properties).
 * For `staff` and `viewer`, returns the assigned `property_id` list from `member_properties`.
 * An empty array means the scoped collaborator has no properties assigned yet.
 */
export async function allowedPropertyIds(c: Context<AppEnv>): Promise<string[] | null> {
  const role = c.get("role");
  if (role === "owner" || role === "manager") return null;
  const userId = c.get("userId");
  if (!userId) return [];
  const rows = await query<{ property_id: string }>(
    c,
    `SELECT property_id FROM member_properties
     WHERE organization_id = $1::uuid AND user_id = $2::uuid`,
    [orgId(c), userId],
  );
  return rows.map((row) => row.property_id);
}

/** True when the current member is allowed to access the given property in their org. */
export async function canAccessProperty(
  c: Context<AppEnv>,
  propertyId: string | null | undefined,
): Promise<boolean> {
  if (!propertyId) return false;
  const allowed = await allowedPropertyIds(c);
  if (allowed === null) return true;
  return allowed.includes(propertyId);
}

/** True when the current member can access a document/entity inside their org. */
export async function canAccessEntity(
  c: Context<AppEnv>,
  entityType: string,
  entityId: string,
): Promise<boolean> {
  const allowed = await allowedPropertyIds(c);
  if (allowed === null) return true;
  if (entityType === "message") return true;
  if (allowed.length === 0) return false;

  const o = orgId(c);
  let rows: { ok: number }[] = [];
  if (entityType === "property") {
    return allowed.includes(entityId);
  }
  if (entityType === "unit") {
    rows = await query<{ ok: number }>(
      c,
      `SELECT 1 AS ok FROM units
       WHERE id = $1::uuid AND organization_id = $2::uuid AND property_id = ANY($3::uuid[])
       LIMIT 1`,
      [entityId, o, allowed],
    );
  } else if (entityType === "lease") {
    rows = await query<{ ok: number }>(
      c,
      `SELECT 1 AS ok FROM leases l
       JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       WHERE l.id = $1::uuid AND l.organization_id = $2::uuid AND u.property_id = ANY($3::uuid[])
       LIMIT 1`,
      [entityId, o, allowed],
    );
  } else if (entityType === "work_order") {
    rows = await query<{ ok: number }>(
      c,
      `SELECT 1 AS ok FROM work_orders
       WHERE id = $1::uuid AND organization_id = $2::uuid AND property_id = ANY($3::uuid[])
       LIMIT 1`,
      [entityId, o, allowed],
    );
  } else if (entityType === "tenant") {
    rows = await query<{ ok: number }>(
      c,
      `SELECT 1 AS ok FROM leases l
       JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
       WHERE l.primary_tenant_id = $1::uuid AND l.organization_id = $2::uuid AND u.property_id = ANY($3::uuid[])
       LIMIT 1`,
      [entityId, o, allowed],
    );
  }
  return rows.length > 0;
}

/** True when the current member can access a rent charge in their org. */
export async function canAccessCharge(c: Context<AppEnv>, chargeId: string): Promise<boolean> {
  const allowed = await allowedPropertyIds(c);
  if (allowed === null) return true;
  if (allowed.length === 0) return false;
  const rows = await query<{ ok: number }>(
    c,
    `SELECT 1 AS ok FROM rent_charges rc
     JOIN leases l ON l.id = rc.lease_id AND l.organization_id = rc.organization_id
     JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
     WHERE rc.id = $1::uuid AND rc.organization_id = $2::uuid AND u.property_id = ANY($3::uuid[])
     LIMIT 1`,
    [chargeId, orgId(c), allowed],
  );
  return rows.length > 0;
}

/** True when the current member can access a payment submission in their org. */
export async function canAccessSubmission(
  c: Context<AppEnv>,
  submissionId: string,
): Promise<boolean> {
  const allowed = await allowedPropertyIds(c);
  if (allowed === null) return true;
  if (allowed.length === 0) return false;
  const rows = await query<{ ok: number }>(
    c,
    `SELECT 1 AS ok FROM payment_submissions s
     JOIN rent_charges rc ON rc.id = s.charge_id AND rc.organization_id = s.organization_id
     JOIN leases l ON l.id = rc.lease_id AND l.organization_id = rc.organization_id
     JOIN units u ON u.id = l.unit_id AND u.organization_id = l.organization_id
     WHERE s.id = $1::uuid AND s.organization_id = $2::uuid AND u.property_id = ANY($3::uuid[])
     LIMIT 1`,
    [submissionId, orgId(c), allowed],
  );
  return rows.length > 0;
}

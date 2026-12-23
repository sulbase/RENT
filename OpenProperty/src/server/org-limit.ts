import {
  ORG_LIMIT_REACHED,
  ORG_MAX_LEASES_SOFT,
  ORG_MAX_PROPERTIES,
  ORG_MAX_TENANTS,
  ORG_MAX_UNITS,
  ORG_MAX_UNITS_PER_PROPERTY,
} from "../shared/org-limits";
import { get, type SqlParam } from "./pg";

type DbCtx = Parameters<typeof get>[0];

async function orgCount(
  c: DbCtx,
  organizationId: string,
  table: "properties" | "units" | "tenants" | "leases",
  extraWhere = "",
  extraParams: SqlParam[] = [],
): Promise<number> {
  const row = await get<{ n: number }>(
    c,
    `SELECT COUNT(*)::int AS n FROM ${table} WHERE organization_id = $1${extraWhere}`,
    [organizationId, ...extraParams],
  );
  return row?.n ?? 0;
}

export async function assertCanAddProperty(
  c: DbCtx,
  organizationId: string,
): Promise<string | null> {
  const n = await orgCount(c, organizationId, "properties");
  return n >= ORG_MAX_PROPERTIES ? ORG_LIMIT_REACHED : null;
}

export async function assertCanAddUnit(
  c: DbCtx,
  organizationId: string,
  propertyId: string,
): Promise<string | null> {
  const property = await get<{ id: string }>(
    c,
    "SELECT id FROM properties WHERE id = $1 AND organization_id = $2",
    [propertyId, organizationId],
  );
  if (!property) return "Propiedad no encontrada";

  const orgUnits = await orgCount(c, organizationId, "units");
  if (orgUnits >= ORG_MAX_UNITS) return ORG_LIMIT_REACHED;

  const onProperty = await orgCount(c, organizationId, "units", " AND property_id = $2", [
    propertyId,
  ]);
  if (onProperty >= ORG_MAX_UNITS_PER_PROPERTY) return ORG_LIMIT_REACHED;

  return null;
}

export async function assertCanAddTenant(c: DbCtx, organizationId: string): Promise<string | null> {
  const n = await orgCount(c, organizationId, "tenants");
  return n >= ORG_MAX_TENANTS ? ORG_LIMIT_REACHED : null;
}

export async function assertCanAddLease(c: DbCtx, organizationId: string): Promise<string | null> {
  const n = await orgCount(c, organizationId, "leases");
  return n >= ORG_MAX_LEASES_SOFT ? ORG_LIMIT_REACHED : null;
}

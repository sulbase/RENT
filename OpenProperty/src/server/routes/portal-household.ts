import { z } from "zod";
import type { Context, Hono } from "hono";
import type { AppEnv } from "../env";
import { get, normalizeRow, normalizeRows, orgId, query, run, uuidParam } from "../pg";
import { MAX_VEHICLES_PER_UNIT } from "../../shared/parking-charge";
import { parseJson } from "../validation";
import {
  EmergencyContactBody,
  contactFromRow,
  deleteEmergencyContact,
  insertEmergencyContact,
  updateEmergencyContact,
} from "../emergency-contacts";

const VEHICLE_TYPES = ["Automóvil", "Motocicleta", "Camioneta", "SUV", "Otro"] as const;

const VehicleBody = z
  .object({
    lease_id: z.string().uuid(),
    make: z.string().trim().max(80).default(""),
    model: z.string().trim().max(80).default(""),
    year: z.number().int().min(1980).max(2100),
    color: z.string().trim().max(40).default(""),
    vehicle_type: z.enum(VEHICLE_TYPES),
    plate_state: z.string().trim().min(1).max(40),
    license_number: z.string().trim().min(1).max(20),
  })
  .strict();

function portalTenant(c: Context<AppEnv>): string | null {
  return c.get("portalTenantId") ?? null;
}

export function mountPortalHouseholdRoutes(app: Hono<AppEnv>) {
  app.get("/api/portal/emergency-contacts", async (c) => {
    const tenantId = portalTenant(c);
    if (!tenantId) return c.json({ error: "No tienes acceso al portal" }, 403);
    const rows = await query(
      c,
      `SELECT id, name, relationship, phone, has_access, metadata, created_at
       FROM tenant_emergency_contacts
       WHERE organization_id = $1 AND tenant_id = $2
       ORDER BY created_at`,
      [orgId(c), tenantId],
    );
    return c.json({ contacts: normalizeRows(rows).map((row) => contactFromRow(row)) });
  });

  app.post("/api/portal/emergency-contacts", async (c) => {
    const tenantId = portalTenant(c);
    if (!tenantId) return c.json({ error: "No tienes acceso al portal" }, 403);
    const parsed = await parseJson(c, EmergencyContactBody);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const d = EmergencyContactBody.parse(parsed.data);
    const row = await insertEmergencyContact(c, tenantId, d);
    if (!row)
      return c.json({ error: "Solo puedes registrar hasta 3 contactos de emergencia" }, 400);
    return c.json({ contact: contactFromRow(row) }, 201);
  });

  app.patch("/api/portal/emergency-contacts/:id", async (c) => {
    const tenantId = portalTenant(c);
    const id = uuidParam(c.req.param("id"));
    if (!tenantId || !id) return c.json({ error: "Not found" }, 404);
    const parsed = await parseJson(c, EmergencyContactBody);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const d = EmergencyContactBody.parse(parsed.data);
    const row = await updateEmergencyContact(c, tenantId, id, d);
    if (!row) return c.json({ error: "Not found" }, 404);
    return c.json({ contact: contactFromRow(row) });
  });

  app.delete("/api/portal/emergency-contacts/:id", async (c) => {
    const tenantId = portalTenant(c);
    const id = uuidParam(c.req.param("id"));
    if (!tenantId || !id) return c.json({ error: "Not found" }, 404);
    const ok = await deleteEmergencyContact(c, tenantId, id);
    if (!ok) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });

  app.get("/api/portal/vehicles", async (c) => {
    const tenantId = portalTenant(c);
    if (!tenantId) return c.json({ error: "No tienes acceso al portal" }, 403);
    const leaseId = uuidParam(c.req.query("lease_id") ?? "");
    if (!leaseId) return c.json({ error: "Elige una unidad" }, 400);
    const rows = await query(
      c,
      `SELECT v.id, v.lease_id, v.make, v.model, v.year, v.color, v.vehicle_type,
              v.plate_state, v.license_number, v.created_at
       FROM tenant_vehicles v
       JOIN leases l ON l.id = v.lease_id AND l.organization_id = v.organization_id
       WHERE v.organization_id = $1 AND v.tenant_id = $2 AND v.lease_id = $3
         AND l.primary_tenant_id = $2
       ORDER BY v.created_at`,
      [orgId(c), tenantId, leaseId],
    );
    return c.json({ vehicles: normalizeRows(rows) });
  });

  app.post("/api/portal/vehicles", async (c) => {
    const tenantId = portalTenant(c);
    if (!tenantId) return c.json({ error: "No tienes acceso al portal" }, 403);
    const parsed = await parseJson(c, VehicleBody);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const d = parsed.data;
    const o = orgId(c);
    const lease = await get(
      c,
      `SELECT id FROM leases
       WHERE id = $1 AND organization_id = $2 AND primary_tenant_id = $3 AND status = 'active'`,
      [d.lease_id, o, tenantId],
    );
    if (!lease) return c.json({ error: "Not found" }, 404);
    const row = await get(
      c,
      `INSERT INTO tenant_vehicles (
         organization_id, tenant_id, lease_id, make, model, year, color,
         vehicle_type, plate_state, license_number
       ) SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
       WHERE (
         SELECT COUNT(*) FROM tenant_vehicles
         WHERE organization_id = $1 AND lease_id = $3
       ) < ${MAX_VEHICLES_PER_UNIT}
       RETURNING id, lease_id, make, model, year, color, vehicle_type, plate_state, license_number, created_at`,
      [
        o,
        tenantId,
        d.lease_id,
        d.make ?? "",
        d.model ?? "",
        d.year,
        d.color ?? "",
        d.vehicle_type,
        d.plate_state,
        d.license_number,
      ],
    );
    if (!row) return c.json({ error: "Esta unidad ya tiene 3 vehículos" }, 409);
    return c.json({ vehicle: normalizeRow(row as Record<string, unknown>) }, 201);
  });

  app.delete("/api/portal/vehicles/:id", async (c) => {
    const tenantId = portalTenant(c);
    const id = uuidParam(c.req.param("id"));
    if (!tenantId || !id) return c.json({ error: "Not found" }, 404);
    const result = await run(
      c,
      `DELETE FROM tenant_vehicles WHERE id = $1 AND organization_id = $2 AND tenant_id = $3`,
      [id, orgId(c), tenantId],
    );
    if (!result.changes) return c.json({ error: "Not found" }, 404);
    return c.json({ ok: true });
  });
}

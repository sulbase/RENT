import { z } from "zod";
import type { Hono } from "hono";
import type { AppEnv } from "../env";
import { collectCascadeKeys, deleteR2Keys } from "../documents/storage";
import { buildUpdate, get, normalizeRow, normalizeRows, orgId, query, run, uuidParam } from "../pg";
import { assertCanAddProperty } from "../org-limit";
import { allowedPropertyIds, canAccessProperty } from "../auth/property-scope";
import { parseJson } from "../validation";
import { isEcuadorCity, isEcuadorProvince } from "../../shared/ecuador-locations";
import {
  PROPERTY_ADDRESS_MAX,
  PROPERTY_CITY_MAX,
  PROPERTY_NAME_MAX,
  PROPERTY_NOTES_MAX,
  PROPERTY_STATE_MAX,
  PROPERTY_ZIP_MAX,
} from "../../shared/property-fields";
import { isValidPropertyYear, PROPERTY_TYPES } from "../../shared/property-types";

const TEXT_TOO_LONG = "Texto demasiado largo";

function validateEcuadorLocation(
  state: string | null | undefined,
  city: string | null | undefined,
) {
  const province = state?.trim() ?? "";
  const cityName = city?.trim() ?? "";
  if (cityName && !province) return "Elige primero la provincia";
  if (province && isEcuadorProvince(province) && cityName && !isEcuadorCity(province, cityName)) {
    return "Ciudad no válida para la provincia";
  }
  return null;
}

export function mountPropertiesRoutes(app: Hono<AppEnv>) {
  const PropertyInput = z.object({
    name: z.string().trim().min(1).max(PROPERTY_NAME_MAX, TEXT_TOO_LONG),
    type: z.enum(PROPERTY_TYPES).optional(),
    address: z.string().max(PROPERTY_ADDRESS_MAX, TEXT_TOO_LONG).optional().nullable(),
    city: z.string().max(PROPERTY_CITY_MAX, TEXT_TOO_LONG).optional().nullable(),
    state: z.string().max(PROPERTY_STATE_MAX, TEXT_TOO_LONG).optional().nullable(),
    zip: z.string().max(PROPERTY_ZIP_MAX, TEXT_TOO_LONG).optional().nullable(),
    year_built: z
      .number()
      .int()
      .optional()
      .nullable()
      .refine((y) => y === null || y === undefined || isValidPropertyYear(y), {
        message: "Año de construcción no válido",
      }),
    notes: z.string().max(PROPERTY_NOTES_MAX, TEXT_TOO_LONG).optional().nullable(),
    color: z.string().max(40).optional(),
  });

  app.get("/api/properties", async (c) => {
    const o = orgId(c);
    const allowed = await allowedPropertyIds(c);
    if (allowed !== null && allowed.length === 0) return c.json({ properties: [] });
    const scopeSql = allowed !== null ? "AND p.id = ANY($2::uuid[])" : "";
    const params = allowed !== null ? [o, allowed] : [o];
    const rows = await query(
      c,
      `SELECT p.*,
       (SELECT COUNT(*)::int FROM units u WHERE u.property_id = p.id AND u.organization_id = p.organization_id) as unit_count,
       (SELECT COUNT(*)::int FROM units u WHERE u.property_id = p.id AND u.organization_id = p.organization_id AND u.status = 'occupied') as occupied_count
     FROM properties p WHERE p.organization_id = $1 ${scopeSql} ORDER BY p.name`,
      params,
    );
    return c.json({ properties: normalizeRows(rows) });
  });

  app.get("/api/properties/:id", async (c) => {
    const id = uuidParam(c.req.param("id"));
    if (!id) return c.json({ error: "Invalid ID" }, 400);
    if (!(await canAccessProperty(c, id))) return c.json({ error: "Not found" }, 404);
    const o = orgId(c);
    const row = await get(c, "SELECT * FROM properties WHERE id = $1 AND organization_id = $2", [
      id,
      o,
    ]);
    if (!row) return c.json({ error: "Not found" }, 404);
    return c.json({ property: normalizeRow(row as Record<string, unknown>) });
  });

  app.post("/api/properties", async (c) => {
    if (c.get("role") !== "owner" && c.get("role") !== "manager") {
      return c.json({ error: "Solo propietarios o administradores pueden crear propiedades" }, 403);
    }
    const parsed = await parseJson(c, PropertyInput);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const d = parsed.data;
    const locError = validateEcuadorLocation(d.state, d.city);
    if (locError) return c.json({ error: locError }, 400);
    const o = orgId(c);
    const limitError = await assertCanAddProperty(c, o);
    if (limitError) return c.json({ error: limitError }, 403);
    const row = await get(
      c,
      `INSERT INTO properties (organization_id, name, type, address, city, state, zip, year_built, notes, color)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [
        o,
        d.name,
        d.type ?? "single_family",
        d.address ?? null,
        d.city ?? null,
        d.state ?? null,
        d.zip ?? null,
        d.year_built ?? null,
        d.notes ?? null,
        d.color ?? "sky",
      ],
    );
    return c.json({ property: normalizeRow(row as Record<string, unknown>) }, 201);
  });

  app.put("/api/properties/:id", async (c) => {
    const id = uuidParam(c.req.param("id"));
    if (!id) return c.json({ error: "Invalid ID" }, 400);
    if (!(await canAccessProperty(c, id))) return c.json({ error: "Not found" }, 404);
    const parsed = await parseJson(c, PropertyInput.partial());
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const o = orgId(c);
    const d = parsed.data;
    if (d.state !== undefined || d.city !== undefined) {
      const existing = await get(
        c,
        "SELECT state, city FROM properties WHERE id = $1 AND organization_id = $2",
        [id, o],
      );
      if (!existing) return c.json({ error: "Not found" }, 404);
      const row = existing as { state: string | null; city: string | null };
      const locError = validateEcuadorLocation(
        d.state !== undefined ? d.state : row.state,
        d.city !== undefined ? d.city : row.city,
      );
      if (locError) return c.json({ error: locError }, 400);
    }
    const { sets, params, next } = buildUpdate(d);
    if (!sets.length) return c.json({ error: "No fields" }, 400);
    params.push(id, o);
    const r = await run(
      c,
      `UPDATE properties SET ${sets.join(", ")} WHERE id = $${next} AND organization_id = $${next + 1}`,
      params,
    );
    if (!r.changes) return c.json({ error: "Not found" }, 404);
    const row = await get(c, "SELECT * FROM properties WHERE id = $1 AND organization_id = $2", [
      id,
      o,
    ]);
    return c.json({ property: normalizeRow(row as Record<string, unknown>) });
  });

  app.delete("/api/properties/:id", async (c) => {
    const id = uuidParam(c.req.param("id"));
    if (!id) return c.json({ error: "Invalid ID" }, 400);
    if (c.get("role") !== "owner" && c.get("role") !== "manager") {
      return c.json(
        { error: "Solo propietarios o administradores pueden eliminar propiedades" },
        403,
      );
    }
    const o = orgId(c);
    const keys = await collectCascadeKeys(c, "property", id);
    const r = await run(c, "DELETE FROM properties WHERE id = $1 AND organization_id = $2", [
      id,
      o,
    ]);
    if (!r.changes) return c.json({ error: "Not found" }, 404);
    await deleteR2Keys(c.env, keys);
    return c.json({ ok: true });
  });
}

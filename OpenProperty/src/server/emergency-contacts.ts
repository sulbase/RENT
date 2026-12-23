import { z } from "zod";
import type { Context } from "hono";
import type { AppEnv } from "./env";
import { parseEcuadorMobilePhone } from "../shared/ecuador-phone";
import { get, orgId, query, run } from "./pg";

export const MAX_EMERGENCY_CONTACTS = 3;

export const EmergencyContactBody = z
  .object({
    first_name: z.string().trim().min(1).max(40),
    last_name: z.string().trim().min(1).max(40),
    phone_country: z.string().trim().min(1).max(8),
    phone_number: z.string().trim().min(1).max(32),
    relationship: z.string().trim().min(1).max(80),
    email: z.string().trim().max(120).optional().default(""),
    company: z.string().trim().max(80).optional().default(""),
    has_access: z.boolean().default(false),
    age: z.number().int().min(0).max(130).optional().default(0),
    country: z.string().trim().max(80).optional().default(""),
    address_line1: z.string().trim().max(120).optional().default(""),
    address_line2: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().max(80).optional().default(""),
    state_region: z.string().trim().max(80).optional().default(""),
    postal_code: z.string().trim().max(20).optional().default(""),
    notes: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export type EmergencyContactInput = z.output<typeof EmergencyContactBody>;

export const StaffEmergencyContactBody = z
  .object({
    first_name: z.string().trim().min(1).max(40),
    last_name: z.string().trim().min(1).max(40),
    relationship: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(1).max(16),
  })
  .strict();

export function staffEmergencyToContactInput(
  d: z.output<typeof StaffEmergencyContactBody>,
): { ok: true; contact: EmergencyContactInput } | { ok: false; error: string } {
  const normalized = parseEcuadorMobilePhone(d.phone);
  if (!normalized) return { ok: false, error: "Teléfono del contacto de emergencia no válido" };
  return {
    ok: true,
    contact: EmergencyContactBody.parse({
      first_name: d.first_name,
      last_name: d.last_name,
      relationship: d.relationship,
      phone_country: "+593",
      phone_number: normalized,
      country: "Ecuador",
    }),
  };
}

function contactName(first: string, last: string): string {
  return `${first} ${last}`.trim().slice(0, 80);
}

function contactPhone(country: string, number: string): string {
  return `${country} ${number}`.trim().slice(0, 40);
}

function metadataFromBody(d: EmergencyContactInput): Record<string, unknown> {
  return {
    first_name: d.first_name,
    last_name: d.last_name,
    phone_country: d.phone_country,
    phone_number: d.phone_number,
    email: d.email ?? "",
    company: d.company ?? "",
    age: d.age ?? 0,
    country: d.country ?? "",
    address_line1: d.address_line1 ?? "",
    address_line2: d.address_line2 ?? "",
    city: d.city ?? "",
    state_region: d.state_region ?? "",
    postal_code: d.postal_code ?? "",
    notes: d.notes ?? "",
  };
}

function parseLegacyName(name: string): { first_name: string; last_name: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return { first_name: "", last_name: "" };
  if (parts.length === 1) return { first_name: parts[0], last_name: "" };
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") };
}

export function contactFromRow(row: Record<string, unknown>) {
  const meta =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};
  const legacy = parseLegacyName(String(row.name ?? ""));
  const phone = String(row.phone ?? "");
  const phoneMatch = phone.match(/^(\+\d{1,4})\s*(.+)$/);

  return {
    id: row.id,
    first_name: String(meta.first_name ?? legacy.first_name),
    last_name: String(meta.last_name ?? legacy.last_name),
    phone_country: String(meta.phone_country ?? phoneMatch?.[1] ?? "+593"),
    phone_number: String(meta.phone_number ?? phoneMatch?.[2] ?? phone),
    relationship: row.relationship,
    email: String(meta.email ?? ""),
    company: String(meta.company ?? ""),
    has_access: Boolean(row.has_access),
    age: Number(meta.age ?? 0),
    country: String(meta.country ?? ""),
    address_line1: String(meta.address_line1 ?? ""),
    address_line2: String(meta.address_line2 ?? ""),
    city: String(meta.city ?? ""),
    state_region: String(meta.state_region ?? ""),
    postal_code: String(meta.postal_code ?? ""),
    notes: String(meta.notes ?? ""),
    created_at: row.created_at,
  };
}

export function householdContactFromRow(row: Record<string, unknown>) {
  const full = contactFromRow(row);
  return {
    id: full.id,
    first_name: full.first_name,
    last_name: full.last_name,
    relationship: full.relationship,
    phone: contactPhone(full.phone_country, full.phone_number),
    phone_number: full.phone_number,
  };
}

export async function emergencyContactCount(c: Context<AppEnv>, tenantId: string): Promise<number> {
  const row = await get(
    c,
    `SELECT COUNT(*)::int AS count
     FROM tenant_emergency_contacts
     WHERE organization_id = $1 AND tenant_id = $2`,
    [orgId(c), tenantId],
  );
  return Number((row as { count: number }).count ?? 0);
}

export async function insertEmergencyContact(
  c: Context<AppEnv>,
  tenantId: string,
  d: EmergencyContactInput,
): Promise<Record<string, unknown> | null> {
  if ((await emergencyContactCount(c, tenantId)) >= MAX_EMERGENCY_CONTACTS) {
    return null;
  }
  return (await get(
    c,
    `INSERT INTO tenant_emergency_contacts (
       organization_id, tenant_id, name, relationship, phone, has_access, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
     RETURNING id, name, relationship, phone, has_access, metadata, created_at`,
    [
      orgId(c),
      tenantId,
      contactName(d.first_name, d.last_name),
      d.relationship,
      contactPhone(d.phone_country, d.phone_number),
      d.has_access ?? false,
      JSON.stringify(metadataFromBody(d)),
    ],
  )) as Record<string, unknown> | null;
}

export async function updateEmergencyContact(
  c: Context<AppEnv>,
  tenantId: string,
  contactId: string,
  d: EmergencyContactInput,
): Promise<Record<string, unknown> | null> {
  return (await get(
    c,
    `UPDATE tenant_emergency_contacts
     SET name = $4, relationship = $5, phone = $6, has_access = $7, metadata = $8::jsonb
     WHERE id = $1 AND organization_id = $2 AND tenant_id = $3
     RETURNING id, name, relationship, phone, has_access, metadata, created_at`,
    [
      contactId,
      orgId(c),
      tenantId,
      contactName(d.first_name, d.last_name),
      d.relationship,
      contactPhone(d.phone_country, d.phone_number),
      d.has_access ?? false,
      JSON.stringify(metadataFromBody(d)),
    ],
  )) as Record<string, unknown> | null;
}

export async function deleteEmergencyContact(
  c: Context<AppEnv>,
  tenantId: string,
  contactId: string,
): Promise<boolean> {
  const result = await run(
    c,
    `DELETE FROM tenant_emergency_contacts
     WHERE id = $1 AND organization_id = $2 AND tenant_id = $3`,
    [contactId, orgId(c), tenantId],
  );
  return Boolean(result.changes);
}

export async function listEmergencyContacts(
  c: Context<AppEnv>,
  tenantId: string,
): Promise<Record<string, unknown>[]> {
  const rows = await query(
    c,
    `SELECT id, name, relationship, phone, has_access, metadata, created_at
     FROM tenant_emergency_contacts
     WHERE organization_id = $1 AND tenant_id = $2
     ORDER BY created_at`,
    [orgId(c), tenantId],
  );
  return rows as Record<string, unknown>[];
}

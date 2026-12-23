import { describe, expect, it } from "vitest";
import {
  ORG_LIMIT_REACHED,
  ORG_MAX_LEASES_SOFT,
  ORG_MAX_PROPERTIES,
  ORG_MAX_TENANTS,
  ORG_MAX_UNITS,
  ORG_MAX_UNITS_PER_PROPERTY,
} from "./org-limits";

describe("org-limits", () => {
  it("defines private-use caps", () => {
    expect(ORG_MAX_PROPERTIES).toBe(20);
    expect(ORG_MAX_UNITS).toBe(60);
    expect(ORG_MAX_UNITS_PER_PROPERTY).toBe(40);
    expect(ORG_MAX_TENANTS).toBe(120);
    expect(ORG_MAX_LEASES_SOFT).toBeGreaterThan(500);
    expect(ORG_LIMIT_REACHED).toBeTruthy();
  });
});
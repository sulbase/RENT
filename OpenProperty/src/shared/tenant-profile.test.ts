import { describe, expect, it } from "vitest";
import { isValidTenantBirthDate, maxTenantBirthDate } from "./tenant-profile";

describe("tenant birth date validation", () => {
  const today = new Date(2026, 11, 23); // 2026-12-23

  it("computes the cutoff date 18 years ago", () => {
    expect(maxTenantBirthDate(18, today)).toBe("2008-12-23");
  });

  it("clamps Feb 29 to Feb 28 in non-leap years", () => {
    const leapDay = new Date(2024, 1, 29); // 2024-02-29
    expect(maxTenantBirthDate(18, leapDay)).toBe("2006-02-28");
  });

  it("accepts valid adult birth dates", () => {
    expect(isValidTenantBirthDate("2008-12-23", 18, today)).toBe(true);
    expect(isValidTenantBirthDate("1990-05-15", 18, today)).toBe(true);
    expect(isValidTenantBirthDate("1900-01-01", 18, today)).toBe(true);
  });

  it("rejects minors, invalid calendar dates, and implausible years", () => {
    expect(isValidTenantBirthDate("2008-12-24", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("1990-99-99", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("1990-02-31", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("2025-02-29", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("0001-01-01", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("1899-12-31", 18, today)).toBe(false);
    expect(isValidTenantBirthDate("1990/05/15", 18, today)).toBe(false);
  });
});

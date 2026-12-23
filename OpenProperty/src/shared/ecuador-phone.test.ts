import { describe, expect, it } from "vitest";
import { parseEcuadorMobilePhone } from "./ecuador-phone";

describe("parseEcuadorMobilePhone", () => {
  it("accepts 9 or 10 digit mobile numbers", () => {
    expect(parseEcuadorMobilePhone("996831420")).toBe("0996831420");
    expect(parseEcuadorMobilePhone("0996321520")).toBe("0996321520");
  });

  it("accepts +593 country code prefix", () => {
    expect(parseEcuadorMobilePhone("+593 996831420")).toBe("0996831420");
    expect(parseEcuadorMobilePhone("+593 0996321520")).toBe("0996321520");
    expect(parseEcuadorMobilePhone("593996831420")).toBe("0996831420");
  });

  it("rejects invalid lengths or prefixes", () => {
    expect(parseEcuadorMobilePhone("12345")).toBeNull();
    expect(parseEcuadorMobilePhone("0881234567")).toBeNull();
    expect(parseEcuadorMobilePhone("1996321520")).toBeNull();
    expect(parseEcuadorMobilePhone("09963215201")).toBeNull();
    expect(parseEcuadorMobilePhone("99683142012")).toBeNull();
    expect(parseEcuadorMobilePhone("+593 99683142")).toBeNull();
  });
});
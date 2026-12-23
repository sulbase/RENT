import { describe, expect, it } from "vitest";
import { formatArea, parseAreaM2Input } from "./format-prefs";

describe("format-prefs (Ecuador / m²)", () => {
  it("formats stored m² without conversion", () => {
    expect(formatArea(85)).toBe("85 m²");
    expect(formatArea(134.7)).toBe("134.7 m²");
  });

  it("parses area input to integer m²", () => {
    expect(parseAreaM2Input(72.4)).toBe(72);
    expect(parseAreaM2Input(0)).toBe(0);
  });
});
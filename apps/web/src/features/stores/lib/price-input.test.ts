import { describe, expect, it } from "vitest";

import { parsePriceInput, priceInputText } from "./price-input";

describe("parsePriceInput", () => {
  it("reads prices with a point, a comma or no decimals", () => {
    expect(["2.50", "2,5", " 3 ", "1999.99"].map((text) => parsePriceInput(text))).toEqual([
      250, 250, 300, 199_999,
    ]);
  });

  it("tells a blank field from text that is no price", () => {
    expect(parsePriceInput("  ")).toBeNull();
    for (const text of ["0", "abc", "1.234", "-2", "1.000,50", "9999999"]) {
      expect(parsePriceInput(text)).toBeUndefined();
    }
  });
});

describe("priceInputText", () => {
  it("round-trips through the field", () => {
    expect(priceInputText(250)).toBe("2.50");
    expect(parsePriceInput(priceInputText(199_999))).toBe(199_999);
    expect(priceInputText(null)).toBe("");
  });
});

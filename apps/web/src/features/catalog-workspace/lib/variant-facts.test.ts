import { describe, expect, it } from "vitest";

import type { PrintingValueLabels } from "@/features/admin/lib/field-value-text";
import { makeAdminPrinting } from "@/test/factories";

import { adminPrintingLabel, variantExtras } from "./variant-facts";

const labels = {
  finishes: { normal: "Normal", foil: "Foil" },
  markers: { promo: "Promo", "top-4": "Top 4" },
  artVariants: { normal: "Normal", altart: "Alt Art" },
  cardSizes: { standard: "Standard", oversized: "Oversized" },
} as unknown as PrintingValueLabels;

describe("variantExtras", () => {
  it("is empty for a plain variant", () => {
    expect(
      variantExtras(
        {
          markerSlugs: [],
          artVariant: "normal",
          isSigned: false,
          isOvernumbered: false,
          size: "standard",
        },
        labels,
      ),
    ).toEqual([]);
  });

  it("names every deviation, markers first", () => {
    expect(
      variantExtras(
        {
          markerSlugs: ["promo", "top-4"],
          artVariant: "altart",
          isSigned: true,
          isOvernumbered: true,
          size: "oversized",
        },
        labels,
      ),
    ).toEqual(["Promo", "Top 4", "Alt Art", "Signed", "Overnumbered", "Oversized"]);
  });

  it("skips what the row does not carry", () => {
    expect(variantExtras({ markerSlugs: ["promo"] }, labels)).toEqual(["Promo"]);
  });
});

const PLAIN = { finish: "normal", artVariant: "normal" };

describe("adminPrintingLabel", () => {
  it("is the code alone for an English normal printing", () => {
    expect(adminPrintingLabel(makeAdminPrinting({ ...PLAIN, shortCode: "OGN-001" }), labels)).toBe(
      "OGN-001",
    );
  });

  it("adds a non-English language, a non-normal finish and the extras", () => {
    const printing = makeAdminPrinting({
      ...PLAIN,
      shortCode: "OGN-001",
      language: "DE",
      finish: "foil",
      markerSlugs: ["promo"],
    });
    expect(adminPrintingLabel(printing, labels)).toBe("OGN-001 · DE · Foil · Promo");
  });

  it("joins both sides' codes on a double-sided printing", () => {
    const printing = makeAdminPrinting({
      ...PLAIN,
      shortCode: "RAD-T07",
      side: 2,
      pairedFace: {
        faceId: "face-2",
        cardId: "other-card",
        cardName: "Shield",
        cardSlug: "shield",
        shortCode: "RAD-T03",
        publicCode: "RAD-T03-EN",
        imageUrl: null,
      },
    });
    expect(adminPrintingLabel(printing, labels)).toBe("RAD-T03 // RAD-T07");
  });
});

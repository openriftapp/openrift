import type { UnifiedMappingPrintingResponse } from "@openrift/shared/types/api/admin";
import { describe, expect, it } from "vitest";

import type { CardListingRow } from "./card-listing-rows";
import { listingHighlight, rankListingPrintings } from "./listing-printing-match";

function printing(
  printingId: string,
  language: string,
  finish: string,
  markerSlugs: string[] = [],
): UnifiedMappingPrintingResponse {
  return {
    printingId,
    shortCode: "SFD-124",
    markerSlugs,
    finish,
    language,
  } as unknown as UnifiedMappingPrintingResponse;
}

describe("listingHighlight", () => {
  it("does not highlight the placeholder language of a Cardmarket listing", () => {
    const listing = {
      marketplace: "cardmarket",
      product: { finish: "foil", language: "EN" },
    } as unknown as CardListingRow;
    expect(listingHighlight(listing).language).toBeUndefined();
  });

  it("highlights a stocked language and the markers of a special listing", () => {
    const listing = {
      marketplace: "tcgplayer",
      product: { externalId: 1, finish: "foil", language: "EN", groupKind: "special" },
    } as unknown as CardListingRow;
    expect(listingHighlight(listing)).toEqual({ finish: "foil", language: "EN", markers: true });
  });
});

describe("rankListingPrintings", () => {
  const printings = [
    printing("en-normal", "EN", "normal"),
    printing("fr-normal", "FR", "normal"),
    printing("en-foil", "EN", "foil"),
    printing("en-promo-foil", "EN", "foil", ["promo"]),
    printing("fr-foil", "FR", "foil"),
  ];

  it("orders printings by how many attributes they share with the listing", () => {
    const ranked = rankListingPrintings(printings, {
      language: "FR",
      finish: "foil",
      markers: true,
    });

    expect(ranked.map((entry) => [entry.printing.printingId, entry.tier])).toEqual([
      ["en-promo-foil", "one"],
      ["fr-foil", "one"],
      ["fr-normal", "two"],
      ["en-foil", "two"],
      ["en-normal", "none"],
    ]);
  });

  it("puts a printing matching every attribute first", () => {
    const ranked = rankListingPrintings(printings, {
      language: "EN",
      finish: "foil",
      markers: false,
    });

    expect(ranked[0]).toEqual({ printing: printings[2], tier: "match" });
  });

  it("ignores the language when the marketplace pools languages", () => {
    const ranked = rankListingPrintings(printings, {
      language: undefined,
      finish: "normal",
      markers: false,
    });

    expect(
      ranked.filter((entry) => entry.tier === "match").map((e) => e.printing.printingId),
    ).toEqual(["en-normal", "fr-normal"]);
    expect(ranked.at(-1)).toEqual({ printing: printings[3], tier: "none" });
  });
});

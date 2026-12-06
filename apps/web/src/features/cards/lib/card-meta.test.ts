import { labelMapOf } from "@openrift/shared/enum-label";
import type {
  CardDetailResponse,
  CatalogPrintingResponse,
} from "@openrift/shared/types/api/catalog";
import { describe, expect, it } from "vitest";

import { stubPrinting } from "@/test/factories";

import type { CardMarketplaceOffer } from "./card-meta";
import {
  buildCardMetaDescription,
  buildCardPriceLine,
  frontImageId,
  getCardFrontImageFullUrl,
  pickCardMetaPrinting,
  printingArt,
  printingDisplayName,
  printingName,
  resolveCardMetaPrinting,
} from "./card-meta";

const baseCard: CardDetailResponse["card"] = {
  id: "card-1",
  slug: "brazen-buccaneer",
  name: "Brazen Buccaneer",
  types: ["unit"],
  superTypes: [],
  domains: ["fury"],
  tokenCardIds: [],
  energy: 3,
  might: 4,
  power: 0,
  mightBonus: null,
  maxCopiesOverride: null,
  additionalLegendCount: null,
  keywords: [],
  tags: [],
  errata: [],
  bans: [],
  numberedSetSlugs: [],
};

function makePrinting(rulesText: string | null): CatalogPrintingResponse {
  return {
    printingId: "p-1",
    side: 1,
    faceId: "p-1",
    cardId: "card-1",
    setId: "set-1",
    shortCode: "OGN-202",
    rarity: "rare",
    artVariant: "normal",
    isSigned: false,
    isOvernumbered: false,
    markers: [],
    distributionChannels: [],
    finish: "normal",
    size: "standard",
    images: [],
    artist: "",
    publicCode: "OGN-202/298",
    printedRulesText: rulesText,
    printedEffectText: null,
    flavorText: null,
    printedName: null,
    printedYear: null,
    comment: null,
    language: "EN",
    canonicalRank: 0,
  };
}

const labels = {
  domains: labelMapOf({ fury: "Fury", calm: "Calm" }),
  cardTypes: labelMapOf({ unit: "Unit", legend: "Legend", gear: "Gear" }),
};

describe("buildCardMetaDescription", () => {
  it("uses the card name, domains and type when no rules text is present", () => {
    expect(buildCardMetaDescription(baseCard, makePrinting(null), labels)).toBe(
      "Brazen Buccaneer is a Fury Unit card from Riftbound.",
    );
  });

  it("joins all types for a multi-type card", () => {
    const unitGear: CardDetailResponse["card"] = {
      ...baseCard,
      types: ["unit", "gear"],
    };
    expect(buildCardMetaDescription(unitGear, makePrinting(null), labels)).toBe(
      "Brazen Buccaneer is a Fury Unit Gear card from Riftbound.",
    );
  });

  it("reads :emoji_shortcodes: in rules text as words", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("Costs :rb_energy_2: less."),
      labels,
    );
    expect(result).not.toContain(":rb_energy_2:");
    expect(result).toContain("Costs 2 energy less.");
  });

  it("keeps the keyword word and drops its brackets", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("[Equip] this to a unit."),
      labels,
    );
    expect(result).not.toContain("[Equip]");
    expect(result).toContain("Equip this to a unit.");
  });

  it("strips markdown emphasis markers from rules text", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("Kill a gear. _(Send it to base.)_"),
      labels,
    );
    expect(result).not.toContain("_");
    expect(result).toContain("Kill a gear. (Send it to base.)");
  });

  it("strips emphasis without breaking the glyph shortcodes it wraps", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("_Pay :rb_energy_2: first._"),
      labels,
    );
    expect(result).toContain("Pay 2 energy first.");
  });

  it("strips the bullet markers on a multi-line effect list", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("Choose one:\n*Draw a card.\n*Ready a rune."),
      labels,
    );
    expect(result).toContain("Choose one: Draw a card. Ready a rune.");
  });

  it("collapses runs of whitespace left behind by stripping", () => {
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("[Equip]  :rb_energy_1:  ready."),
      labels,
    );
    expect(result).not.toMatch(/ {2}/u);
  });

  it("truncates with ellipsis when over the description budget", () => {
    const long = "a ".repeat(200);
    const result = buildCardMetaDescription(baseCard, makePrinting(long), labels);
    expect(result.length).toBeLessThanOrEqual(155);
    expect(result.endsWith("…")).toBe(true);
  });

  it("inserts the price line between the type sentence and the rules text", () => {
    const offers: CardMarketplaceOffer[] = [
      { seller: "TCGplayer", currency: "USD", priceLow: 3.42, priceHigh: 5.1, offerCount: 2 },
    ];
    const result = buildCardMetaDescription(
      baseCard,
      makePrinting("Deal 2 damage."),
      labels,
      offers,
    );
    expect(result).toBe(
      "Brazen Buccaneer is a Fury Unit card from Riftbound. Prices from $3.42 (TCGplayer). Deal 2 damage.",
    );
  });

  it("omits the price line when there are no offers", () => {
    const result = buildCardMetaDescription(baseCard, makePrinting(null), labels, []);
    expect(result).toBe("Brazen Buccaneer is a Fury Unit card from Riftbound.");
  });

  it("omits the rules-text segment entirely when it strips down to nothing", () => {
    const result = buildCardMetaDescription(baseCard, makePrinting("[>]"), labels);
    expect(result).toBe("Brazen Buccaneer is a Fury Unit card from Riftbound.");
  });
});

describe("buildCardPriceLine", () => {
  it("formats the first offer's low price in its currency", () => {
    const offers: CardMarketplaceOffer[] = [
      { seller: "TCGplayer", currency: "USD", priceLow: 3.42, priceHigh: 5.1, offerCount: 2 },
      { seller: "Cardmarket", currency: "EUR", priceLow: 2.95, priceHigh: 4, offerCount: 3 },
    ];
    expect(buildCardPriceLine(offers)).toBe("Prices from $3.42 (TCGplayer).");
  });

  it("formats EUR marketplaces with the EUR shape", () => {
    const offers: CardMarketplaceOffer[] = [
      { seller: "Cardmarket", currency: "EUR", priceLow: 2.95, priceHigh: 4, offerCount: 3 },
    ];
    expect(buildCardPriceLine(offers)).toBe("Prices from €2.95 (Cardmarket).");
  });

  it("returns null with no offers", () => {
    expect(buildCardPriceLine([])).toBeNull();
  });
});

describe("frontImageId", () => {
  it("returns the side's first image id", () => {
    const printing: CatalogPrintingResponse = {
      ...makePrinting(null),
      images: [{ imageId: "first-id" }, { imageId: "second-id" }],
    };
    expect(frontImageId(printing)).toBe("first-id");
  });

  it("returns null when the printing has no front image", () => {
    expect(frontImageId(makePrinting(null))).toBeNull();
  });

  it("returns null for a missing printing", () => {
    expect(frontImageId(undefined)).toBeNull();
  });
});

describe("getCardFrontImageFullUrl", () => {
  it("returns the front image full URL when the printing has one", () => {
    const printingWithImages: CatalogPrintingResponse = {
      ...makePrinting(null),
      printingId: "p-2",
      images: [
        { imageId: "019d6c25-b081-74b3-a901-64da4ae0bbbb" },
        { imageId: "019d6c25-b081-74b3-a901-64da4ae0aaaa" },
      ],
    };
    expect(getCardFrontImageFullUrl(printingWithImages)).toBe(
      "/media/cards/019d6c25-b081-74b3-a901-64da4ae0bbbb-full.webp",
    );
  });

  it("returns undefined when the printing has no front image", () => {
    expect(getCardFrontImageFullUrl(makePrinting(null))).toBeUndefined();
  });

  it("returns undefined when no printing is given", () => {
    expect(getCardFrontImageFullUrl(undefined)).toBeUndefined();
  });
});

describe("pickCardMetaPrinting", () => {
  const LANG_ORDER = ["EN", "DE", "JA"] as const;

  it("returns undefined when there are no printings", () => {
    expect(pickCardMetaPrinting([], LANG_ORDER)).toBeUndefined();
  });

  it("prefers the EN printing even when printings[0] is in another language", () => {
    const ja: CatalogPrintingResponse = {
      ...makePrinting("JA text"),
      printingId: "p-ja",
      language: "JA",
    };
    const en: CatalogPrintingResponse = {
      ...makePrinting("EN text"),
      printingId: "p-en",
      language: "EN",
    };
    expect(pickCardMetaPrinting([ja, en], LANG_ORDER)?.printingId).toBe("p-en");
  });

  it("falls back to the first printing when none match the preferred language", () => {
    const ja: CatalogPrintingResponse = {
      ...makePrinting(null),
      printingId: "p-ja",
      language: "JA",
    };
    const de: CatalogPrintingResponse = {
      ...makePrinting(null),
      printingId: "p-de",
      language: "DE",
    };
    const picked = pickCardMetaPrinting([ja, de], ["EN"]);
    expect(picked).toBeDefined();
    expect([ja.printingId, de.printingId]).toContain(picked?.printingId);
  });
});

describe("resolveCardMetaPrinting", () => {
  const LANG_ORDER = ["EN", "DE", "JA"] as const;
  const en: CatalogPrintingResponse = {
    ...makePrinting("EN text"),
    printingId: "p-en",
    language: "EN",
  };
  const ja: CatalogPrintingResponse = {
    ...makePrinting("JA text"),
    printingId: "p-ja",
    language: "JA",
  };

  it("returns the pinned printing even when it isn't the language-preferred one", () => {
    expect(resolveCardMetaPrinting([en, ja], "p-ja", LANG_ORDER)?.printingId).toBe("p-ja");
  });

  it("falls back to the preferred printing when printingId is undefined", () => {
    expect(resolveCardMetaPrinting([ja, en], undefined, LANG_ORDER)?.printingId).toBe("p-en");
  });

  it("falls back to the preferred printing when printingId matches nothing", () => {
    expect(resolveCardMetaPrinting([ja, en], "does-not-exist", LANG_ORDER)?.printingId).toBe(
      "p-en",
    );
  });

  it("returns undefined when there are no printings", () => {
    expect(resolveCardMetaPrinting([], "p-ja", LANG_ORDER)).toBeUndefined();
  });
});

describe("printingArt", () => {
  it("flags battlefield art as landscape", () => {
    const printing = stubPrinting({
      images: [{ imageId: "bf-id" }],
      card: { types: ["battlefield"] },
    });
    expect(printingArt(printing)).toEqual({ imageId: "bf-id", landscape: true });
  });

  it("keeps other cards portrait", () => {
    const printing = stubPrinting({ images: [{ imageId: "unit-id" }] });
    expect(printingArt(printing)).toEqual({ imageId: "unit-id", landscape: false });
  });

  it("returns no art for a printing missing from the catalog", () => {
    expect(printingArt(undefined)).toEqual({ imageId: null, landscape: false });
  });
});

describe("printingDisplayName", () => {
  it("names a double-sided printing by both cards", () => {
    const bird = stubPrinting({
      card: { name: "Bird" },
      pairedSide: {
        faceId: "f",
        cardId: "gold",
        cardName: "Gold",
        cardSlug: "gold",
        shortCode: "T-05",
      },
    });
    expect(printingDisplayName(bird)).toBe("Bird // Gold");
    expect(printingDisplayName({ ...bird, pairedSide: undefined })).toBe("Bird");
  });

  it("puts side 1's card first when shown from side 2", () => {
    const gold = stubPrinting({
      side: 2,
      card: { name: "Gold" },
      pairedSide: {
        faceId: "f",
        cardId: "bird",
        cardName: "Bird",
        cardSlug: "bird",
        shortCode: "T-01",
      },
    });
    expect(printingDisplayName(gold)).toBe("Bird // Gold");
  });
});

describe("resolveCardMetaPrinting on a card printed on both sides", () => {
  const front = stubPrinting({ printingId: "buff-pair", slug: "ogn-t09", side: 1, cardId: "buff" });
  const back = stubPrinting({ printingId: "buff-pair", slug: "ogn-t09", side: 2, cardId: "buff" });

  it("picks the side named in the URL", () => {
    expect(resolveCardMetaPrinting([front, back], "ogn-t09", ["EN"], 2)).toBe(back);
  });

  it("defaults to side 1", () => {
    expect(resolveCardMetaPrinting([front, back], "ogn-t09", ["EN"])).toBe(front);
  });

  it("falls back to the only side showing the card", () => {
    expect(resolveCardMetaPrinting([back], "ogn-t09", ["EN"])).toBe(back);
  });
});

describe("printingName", () => {
  const legend = { name: "Emperor of the Sands", types: ["legend" as const], tags: ["Azir"] };

  it("composes a legend's character prefix when there is no printed name", () => {
    expect(printingName({ printedName: null }, legend)).toBe("Azir, Emperor of the Sands");
  });

  it("composes the prefix when the printed name repeats the stored name", () => {
    expect(printingName({ printedName: "Emperor of the Sands" }, legend)).toBe(
      "Azir, Emperor of the Sands",
    );
  });

  it("prefers a printed name that differs from the stored name", () => {
    expect(printingName({ printedName: "Kaiser der Sande" }, legend)).toBe("Kaiser der Sande");
  });
});

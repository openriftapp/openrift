import { describe, expect, it } from "vitest";

import {
  fallbackArtDifferences,
  findPrintingArtFallback,
  findStandardArtFallback,
  isStandardPrinting,
} from "./standard.js";
import { makePrinting as stubPrinting } from "./test-factories.js";
import type { Marker, Printing } from "./types/catalog.js";

function makePrinting(overrides: Partial<Printing> = {}): Printing {
  return stubPrinting({
    printingId: "00000000-0000-0000-0000-000000000001",
    cardId: "00000000-0000-0000-0000-000000000001",
    shortCode: "SET1-001",
    setId: "00000000-0000-0000-0000-0000000000a1",
    artist: "Jane Doe",
    publicCode: "ABCD",
    card: { slug: "SET1-001", domains: ["fury"], energy: 3, might: 2, power: 4, mightBonus: 0 },
    ...overrides,
  });
}

const aMarker: Marker = { id: "m1", slug: "stamp", label: "Stamp", description: null };

describe("isStandardPrinting", () => {
  const lowRarities = ["common", "uncommon"];
  const alwaysFoilRarities = ["rare", "epic"];
  const allRarities = [...lowRarities, ...alwaysFoilRarities, "showcase"];

  describe("finish × rarity matrix (normal art, unsigned, no markers, no foil twin)", () => {
    for (const rarity of lowRarities) {
      it(`${rarity} + normal is standard`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "normal" }))).toBe(true);
      });
      it(`${rarity} + foil is NOT standard (foil is premium at low rarity)`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "foil" }))).toBe(false);
      });
    }
    for (const rarity of alwaysFoilRarities) {
      it(`${rarity} + normal is standard when the card has no foil version`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "normal" }))).toBe(true);
      });
      it(`${rarity} + foil is standard (foil is the plain version of always-foil rarities)`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "foil" }))).toBe(true);
      });
    }
    for (const finish of ["normal", "foil"]) {
      it(`showcase + ${finish} is NOT standard (a collector tier, never the plain version)`, () => {
        expect(isStandardPrinting(makePrinting({ rarity: "showcase", finish }))).toBe(false);
      });
    }
    for (const rarity of allRarities) {
      it(`${rarity} + metal is NOT standard`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "metal" }))).toBe(false);
      });
      it(`${rarity} + metal-deluxe is NOT standard`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "metal-deluxe" }))).toBe(false);
      });
      it(`${rarity} + shatter-foil is NOT standard`, () => {
        expect(isStandardPrinting(makePrinting({ rarity, finish: "shatter-foil" }))).toBe(false);
      });
    }
  });

  describe("the foil twin exception", () => {
    for (const rarity of alwaysFoilRarities) {
      it(`${rarity} + normal is NOT standard when a foil twin exists`, () => {
        expect(
          isStandardPrinting(makePrinting({ rarity, finish: "normal", hasFoilTwin: true })),
        ).toBe(false);
      });
      it(`${rarity} + foil stays standard even with the flag set`, () => {
        expect(
          isStandardPrinting(makePrinting({ rarity, finish: "foil", hasFoilTwin: true })),
        ).toBe(true);
      });
    }
    for (const rarity of lowRarities) {
      it(`${rarity} + normal stays standard when a foil twin exists`, () => {
        expect(
          isStandardPrinting(makePrinting({ rarity, finish: "normal", hasFoilTwin: true })),
        ).toBe(true);
      });
    }
  });

  it("an oversized printing is never standard", () => {
    expect(isStandardPrinting(makePrinting({ size: "oversized" }))).toBe(false);
  });

  it("a signed printing is never standard", () => {
    expect(isStandardPrinting(makePrinting({ isSigned: true }))).toBe(false);
  });

  it("a promo (marker present) printing is never standard", () => {
    expect(isStandardPrinting(makePrinting({ markers: [aMarker] }))).toBe(false);
  });

  it("a non-normal art variant is never standard", () => {
    expect(isStandardPrinting(makePrinting({ artVariant: "altart" }))).toBe(false);
    expect(isStandardPrinting(makePrinting({ artVariant: "ultimate" }))).toBe(false);
  });

  it("an overnumbered printing is never standard, whatever its art", () => {
    expect(isStandardPrinting(makePrinting({ isOvernumbered: true }))).toBe(false);
    expect(isStandardPrinting(makePrinting({ isOvernumbered: true, artVariant: "altart" }))).toBe(
      false,
    );
  });

  it("treats falsy art variant as normal", () => {
    expect(isStandardPrinting(makePrinting({ artVariant: "" }))).toBe(true);
  });

  it("rejects when several disqualifiers stack", () => {
    expect(
      isStandardPrinting(
        makePrinting({ rarity: "rare", finish: "foil", isSigned: true, markers: [aMarker] }),
      ),
    ).toBe(false);
  });
});

describe("findStandardArtFallback", () => {
  const frontImage = (imageId: string) => [{ imageId }];

  it("takes the same face from a standard printing whose faces are both this card", () => {
    const pairedSide = {
      faceId: "other-face",
      cardId: "00000000-0000-0000-0000-000000000001",
      cardName: "Card",
      cardSlug: "card",
      shortCode: "SET-001",
    };
    const back = makePrinting({
      printingId: "p-target",
      side: 2,
      pairedSide,
      artVariant: "altart",
      images: [],
    });
    const standardFront = makePrinting({
      printingId: "p-standard",
      side: 1,
      pairedSide,
      images: frontImage("img-front"),
    });
    const standardBack = { ...standardFront, side: 2 as const, images: frontImage("img-back") };
    expect(findStandardArtFallback(back, [standardFront, standardBack])?.image.imageId).toBe(
      "img-back",
    );
  });

  it("prefers the same-language standard printing over the EN one", () => {
    const target = makePrinting({ printingId: "p-target", language: "SC", artVariant: "altart" });
    const scStandard = makePrinting({
      printingId: "p-sc",
      language: "SC",
      canonicalRank: 5,
      images: frontImage("img-sc"),
    });
    const enStandard = makePrinting({
      printingId: "p-en",
      language: "EN",
      canonicalRank: 1,
      images: frontImage("img-en"),
    });
    const result = findStandardArtFallback(target, [target, enStandard, scStandard]);
    expect(result?.printing?.printingId).toBe("p-sc");
    expect(result?.image.imageId).toBe("img-sc");
  });

  it("falls back to the EN standard printing when the language has none with an image", () => {
    const target = makePrinting({ printingId: "p-target", language: "SC" });
    const scStandardNoImage = makePrinting({ printingId: "p-sc", language: "SC", images: [] });
    const enStandard = makePrinting({
      printingId: "p-en",
      language: "EN",
      images: frontImage("img-en"),
    });
    const result = findStandardArtFallback(target, [target, scStandardNoImage, enStandard]);
    expect(result?.printing?.printingId).toBe("p-en");
  });

  it("never returns the printing itself even when it already has an image", () => {
    const target = makePrinting({
      printingId: "p-target",
      language: "EN",
      images: frontImage("img-a"),
    });
    expect(findStandardArtFallback(target, [target])).toBeNull();
  });

  it("ignores non-standard candidates (alt art, markers, metal)", () => {
    const target = makePrinting({ printingId: "p-target", language: "EN" });
    const altArt = makePrinting({
      printingId: "p-alt",
      artVariant: "altart",
      images: frontImage("img-alt"),
    });
    const promo = makePrinting({
      printingId: "p-promo",
      markers: [aMarker],
      images: frontImage("img-p"),
    });
    const metal = makePrinting({
      printingId: "p-metal",
      finish: "metal",
      images: frontImage("img-m"),
    });
    expect(findStandardArtFallback(target, [target, altArt, promo, metal])).toBeNull();
  });

  it("picks the lowest canonicalRank among same-language standard candidates", () => {
    const target = makePrinting({ printingId: "p-target", language: "EN" });
    const reprint = makePrinting({
      printingId: "p-reprint",
      canonicalRank: 9,
      images: frontImage("img-r"),
    });
    const canonical = makePrinting({
      printingId: "p-canon",
      canonicalRank: 2,
      images: frontImage("img-c"),
    });
    const result = findStandardArtFallback(target, [target, reprint, canonical]);
    expect(result?.printing?.printingId).toBe("p-canon");
  });

  it("does not fall back across cards", () => {
    const target = makePrinting({ printingId: "p-target", cardId: "card-a", language: "EN" });
    const otherCard = makePrinting({
      printingId: "p-other",
      cardId: "card-b",
      images: frontImage("img-o"),
    });
    expect(findStandardArtFallback(target, [target, otherCard])).toBeNull();
  });

  it("returns null when there are no candidates at all", () => {
    expect(findStandardArtFallback(makePrinting({ printingId: "p-target" }), [])).toBeNull();
  });

  describe("admin override", () => {
    it("suppresses the substitute entirely in `none` mode", () => {
      const target = makePrinting({ printingId: "p-target", fallbackArtMode: "none" });
      const standard = makePrinting({ printingId: "p-std", images: frontImage("img-std") });
      expect(findStandardArtFallback(target, [target, standard])).toBeNull();
    });

    it("shows the pinned image instead of the standard printing's", () => {
      const target = makePrinting({
        printingId: "p-target",
        artVariant: "altart",
        fallbackArtMode: "pinned",
        fallbackImageId: "img-pinned",
      });
      const standard = makePrinting({ printingId: "p-std", images: frontImage("img-std") });
      const result = findStandardArtFallback(target, [target, standard]);
      expect(result?.image.imageId).toBe("img-pinned");
    });

    it("names the sibling printing a pinned image came from", () => {
      const target = makePrinting({
        printingId: "p-target",
        fallbackArtMode: "pinned",
        fallbackImageId: "img-alt",
      });
      const altArt = makePrinting({
        printingId: "p-alt",
        artVariant: "altart",
        images: frontImage("img-alt"),
      });
      const result = findStandardArtFallback(target, [target, altArt]);
      expect(result?.printing?.printingId).toBe("p-alt");
      expect(result?.image.imageId).toBe("img-alt");
    });

    it("resolves a pin to a null printing when no sibling carries that image", () => {
      const target = makePrinting({
        printingId: "p-target",
        fallbackArtMode: "pinned",
        fallbackImageId: "img-uploaded",
      });
      const standard = makePrinting({ printingId: "p-std", images: frontImage("img-std") });
      const result = findStandardArtFallback(target, [target, standard]);
      expect(result?.printing).toBeNull();
      expect(result?.image).toEqual({ imageId: "img-uploaded" });
    });

    it("shows a pinned scan of another printing", () => {
      const target = makePrinting({
        printingId: "p-target",
        fallbackArtMode: "pinned",
        fallbackImageId: "img-back",
      });
      const backOnly = makePrinting({
        printingId: "p-back",
        images: [{ imageId: "img-back" }],
      });
      const result = findStandardArtFallback(target, [target, backOnly]);
      expect(result?.printing?.printingId).toBe("p-back");
    });

    it("derives as usual when a pin arrives without a servable image", () => {
      const target = makePrinting({ printingId: "p-target", fallbackArtMode: "pinned" });
      const standard = makePrinting({ printingId: "p-std", images: frontImage("img-std") });
      const result = findStandardArtFallback(target, [target, standard]);
      expect(result?.printing?.printingId).toBe("p-std");
    });
  });
});

describe("findPrintingArtFallback", () => {
  const target = makePrinting({
    printingId: "p-fr",
    language: "FR",
    isOvernumbered: true,
    rarity: "showcase",
    images: [],
  });
  const standard = makePrinting({
    printingId: "p-en",
    language: "EN",
    rarity: "common",
    finish: "normal",
    images: [{ imageId: "img-standard" }],
  });
  const equivalent = makePrinting({
    ...target,
    printingId: "p-en-numbered",
    language: "EN",
    images: [{ imageId: "img-numbered" }],
  });

  it("prefers the same-treatment printing over the standard printing", () => {
    expect(findPrintingArtFallback(target, [target, standard, equivalent])?.image.imageId).toBe(
      "img-numbered",
    );
  });

  it("ignores another collector number in the same set", () => {
    const otherCode = { ...equivalent, printingId: "p-other", shortCode: "SET-001b" };
    expect(findPrintingArtFallback(target, [target, otherCode, standard])?.printing).toBe(standard);
  });

  it("keeps a standard printing on its own language before the EN printing of its set", () => {
    const plain = makePrinting({ printingId: "p-fr", language: "FR", images: [] });
    const frReprint = makePrinting({
      printingId: "p-fr-reprint",
      language: "FR",
      setId: "set-2",
      shortCode: "SET2-010",
      canonicalRank: 9,
      images: [{ imageId: "img-fr" }],
    });
    const enSameSet = makePrinting({
      printingId: "p-en",
      language: "EN",
      images: [{ imageId: "img-en" }],
    });
    expect(findPrintingArtFallback(plain, [plain, enSameSet, frReprint])?.printing).toBe(frReprint);
  });

  it("ignores same-treatment printings from another set", () => {
    const otherSet = { ...equivalent, setId: "other-set" };
    expect(findPrintingArtFallback(target, [target, otherSet, standard])?.printing).toBe(standard);
  });

  it("skips a same-treatment printing without an image", () => {
    const imageless = { ...equivalent, images: [] };
    expect(findPrintingArtFallback(target, [imageless, standard])?.printing).toBe(standard);
  });

  it("ignores printings of another card", () => {
    const wrongCard = { ...equivalent, cardId: "other-card" };
    expect(findPrintingArtFallback(target, [target, wrongCard, standard])?.printing).toBe(standard);
  });

  it("keeps the correct side when the same card appears on both faces", () => {
    const pairedSide = {
      faceId: "other-face",
      cardId: target.cardId,
      cardName: target.card.name,
      cardSlug: target.card.slug,
      shortCode: target.shortCode,
    };
    const back = { ...target, side: 2 as const, pairedSide };
    const englishFront = { ...equivalent, side: 1 as const, pairedSide };
    const englishBack = {
      ...equivalent,
      side: 2 as const,
      pairedSide,
      images: [{ imageId: "img-numbered-back" }],
    };
    expect(findPrintingArtFallback(back, [englishFront, englishBack])?.image.imageId).toBe(
      "img-numbered-back",
    );
  });

  it("respects manual overrides even when there is a matching edition", () => {
    expect(
      findPrintingArtFallback({ ...target, fallbackArtMode: "none" }, [equivalent]),
    ).toBeNull();
    const pinned = { ...target, fallbackArtMode: "pinned" as const, fallbackImageId: "img-pinned" };
    expect(findPrintingArtFallback(pinned, [equivalent])?.image.imageId).toBe("img-pinned");
  });
});

describe("fallbackArtDifferences", () => {
  it("is empty for a plain printing with the same language", () => {
    expect(fallbackArtDifferences(makePrinting(), makePrinting())).toEqual([]);
  });

  it("flags a pinned substitute when there is no art printing", () => {
    expect(fallbackArtDifferences(makePrinting(), null)).toEqual([{ kind: "substitute" }]);
  });

  it("reports the art language when it differs", () => {
    expect(fallbackArtDifferences(makePrinting({ language: "FR" }), makePrinting())).toEqual([
      { kind: "language", language: "EN" },
    ]);
  });

  it("lists markers, treatments, signed and metal finishes", () => {
    const tags = fallbackArtDifferences(
      makePrinting({
        markers: [aMarker],
        artVariant: "altart",
        isOvernumbered: true,
        isSigned: true,
        finish: "metal",
      }),
      makePrinting(),
    );
    expect(tags).toEqual([
      { kind: "marker", slug: "stamp", label: "Stamp" },
      { kind: "artVariant", slug: "altart" },
      { kind: "overnumbered" },
      { kind: "signed" },
      { kind: "finish", slug: "metal" },
    ]);
  });

  it("omits treatments the art already shows", () => {
    const treated = {
      markers: [aMarker],
      artVariant: "altart" as const,
      isOvernumbered: true,
      isSigned: true,
      finish: "metal" as const,
    };
    expect(
      fallbackArtDifferences(
        makePrinting({ ...treated, language: "FR" }),
        makePrinting({ ...treated, language: "EN" }),
      ),
    ).toEqual([{ kind: "language", language: "EN" }]);
  });

  it("ignores foil finishes", () => {
    expect(fallbackArtDifferences(makePrinting({ finish: "foil" }), makePrinting())).toEqual([]);
  });
});

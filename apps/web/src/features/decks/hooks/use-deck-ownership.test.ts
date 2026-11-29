import { readFileSync } from "node:fs";
import path from "node:path";

import { deckCardKey } from "@openrift/shared/deck-cards";
import { EMPTY_PRICE_LOOKUP } from "@openrift/shared/price-lookup";
import { describe, expect, it, beforeEach } from "vitest";

import {
  resetIdCounter,
  stubCardOwnership,
  stubDeckBuilderCard,
  stubPriceLookup,
  stubPrinting,
} from "@/test/factories";

import { computeDeckOwnership, lockedReasonText } from "./use-deck-ownership";

const EN_FIRST: readonly string[] = ["EN", "DE", "SC"];

beforeEach(() => {
  resetIdCounter();
});

describe("computeDeckOwnership", () => {
  it("returns all zeros for an empty deck", () => {
    const result = computeDeckOwnership([], [], {}, "tcgplayer", EMPTY_PRICE_LOOKUP, EN_FIRST);

    expect(result.totalNeeded).toBe(0);
    expect(result.totalOwned).toBe(0);
    expect(result.missingCount).toBe(0);
    expect(result.requiredZoneMissing).toBe(0);
    expect(result.sideboardMissing).toBe(0);
    expect(result.missingCards).toHaveLength(0);
  });

  it("marks a fully owned card correctly", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 3, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const owned = { [printingId]: 3 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalNeeded).toBe(3);
    expect(result.totalOwned).toBe(3);
    expect(result.missingCount).toBe(0);
    expect(result.missingCards).toHaveLength(0);

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry).toBeDefined();
    expect(entry?.shortfall).toBe(0);
  });

  it("sums a card's entries in one zone across their printings", () => {
    const cardId = "card-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: "foil" }),
    ];
    const printings = [
      stubPrinting({ printingId: "standard", cardId }),
      stubPrinting({ printingId: "foil", cardId, finish: "foil" }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { standard: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.needed).toBe(3);
    expect(entry?.owned).toBe(1);
    expect(entry?.shortfall).toBe(2);
  });

  it("gives each printing row its own share, never below zero", () => {
    const cardId = "card-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: null }),
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: "fr" }),
    ];
    const printings = [
      stubPrinting({ printingId: "en", cardId }),
      stubPrinting({ printingId: "fr", cardId, language: "FR" }),
    ];

    const ownedCases: Record<string, number>[] = [{}, { en: 1 }, { en: 1, fr: 1 }];
    for (const owned of ownedCases) {
      const result = computeDeckOwnership(
        deckCards,
        printings,
        owned,
        "tcgplayer",
        EMPTY_PRICE_LOOKUP,
        EN_FIRST,
      );
      const shown = deckCards.map((card) => {
        const entry = result.byDeckEntry.get(deckCardKey(card));
        return card.quantity - (entry?.shortfall ?? 0);
      });
      expect(shown.every((count) => count >= 0)).toBe(true);
      expect(shown.reduce((sum, count) => sum + count, 0)).toBe(Object.keys(owned).length);
    }
  });

  it("gives an owned copy to the row of its own printing first", () => {
    const cardId = "card-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: null }),
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: "fr" }),
    ];
    const printings = [
      stubPrinting({ printingId: "en", cardId }),
      stubPrinting({ printingId: "fr", cardId, language: "FR" }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { fr: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(deckCards.map((card) => result.byDeckEntry.get(deckCardKey(card))?.owned)).toEqual([
      0, 1,
    ]);
    expect(result.byCardZone.get(`${cardId}:main`)?.owned).toBe(1);
    expect(result.totalOwned).toBe(1);
  });

  it("counts a double-sided copy for each of its cards and links the missing side", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "bird", quantity: 1, zone: "main" }),
      stubDeckBuilderCard({ cardId: "gold", quantity: 2, zone: "main" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pair", side: 1, cardId: "bird" }),
      stubPrinting({ printingId: "pair", side: 2, cardId: "gold" }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { pair: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.byCardZone.get("bird:main")?.shortfall).toBe(0);
    expect(result.byCardZone.get("gold:main")?.shortfall).toBe(1);
    expect(result.missingCards.map((card) => card.displayPrinting?.sideKey)).toEqual(["pair:2"]);
  });

  it("prices a double-sided printing once for both of its cards", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "bird", quantity: 1, zone: "main" }),
      stubDeckBuilderCard({ cardId: "gold", quantity: 2, zone: "main" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pair", side: 1, cardId: "bird" }),
      stubPrinting({ printingId: "pair", side: 2, cardId: "gold" }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      stubPriceLookup({ pair: { tcgplayer: 100 } }),
      EN_FIRST,
    );

    expect(result.deckValue).toBe(200);
    expect(result.missingValue).toBe(200);
    expect(result.asDisplayedValue).toBe(200);
  });

  it("counts the deck proper (runes included, sideboard excluded) for the required-zone basis", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "rune-1", quantity: 12, zone: "runes" }),
      stubDeckBuilderCard({ cardId: "unit-1", quantity: 3, zone: "main" }),
      stubDeckBuilderCard({ cardId: "side-1", quantity: 2, zone: "sideboard" }),
    ];
    const printings = [
      stubPrinting({ printingId: "printing-rune", cardId: "rune-1" }),
      stubPrinting({ printingId: "printing-unit", cardId: "unit-1" }),
      stubPrinting({ printingId: "printing-side", cardId: "side-1" }),
    ];
    const owned = { "printing-rune": 12, "printing-unit": 1, "printing-side": 2 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalNeeded).toBe(17);
    expect(result.totalOwned).toBe(15);
    expect(result.requiredZoneNeeded).toBe(15);
    expect(result.requiredZoneOwned).toBe(13);
    expect(result.requiredZoneMissing).toBe(2);
    expect(result.sideboardMissing).toBe(0);
  });

  it("splits the missing count between the deck proper and the sideboard", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "unit-1", quantity: 3, zone: "main" }),
      stubDeckBuilderCard({ cardId: "side-1", quantity: 2, zone: "sideboard" }),
      stubDeckBuilderCard({ cardId: "spare-1", quantity: 4, zone: "overflow" }),
    ];
    const printings = [
      stubPrinting({ printingId: "printing-unit", cardId: "unit-1" }),
      stubPrinting({ printingId: "printing-side", cardId: "side-1" }),
      stubPrinting({ printingId: "printing-spare", cardId: "spare-1" }),
    ];
    const owned = { "printing-unit": 2, "printing-side": 0, "printing-spare": 0 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.requiredZoneMissing).toBe(1);
    expect(result.sideboardMissing).toBe(2);
    expect(result.missingCount).toBe(3);
    expect(result.requiredZoneMissing + result.sideboardMissing).toBe(result.missingCount);
  });

  it("prices missing copies at the cheapest printing in the viewer's languages", () => {
    const cardId = "card-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main", preferredPrintingId: "fancy" }),
    ];
    const printings = [
      stubPrinting({ printingId: "fancy", cardId, language: "EN" }),
      stubPrinting({ printingId: "cheap-en", cardId, language: "EN" }),
      stubPrinting({ printingId: "cheaper-sc", cardId, language: "SC" }),
    ];
    const prices = stubPriceLookup({
      fancy: { tcgplayer: 5000 },
      "cheap-en": { tcgplayer: 300 },
      "cheaper-sc": { tcgplayer: 100 },
    });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, ["EN"]);

    expect(result.missingValue).toBe(600);
    expect(result.missingAsDisplayedValue).toBe(10_000);
    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.cheapestPrice).toBe(300);
    expect(entry?.cheapestPrinting?.id).toBe("cheap-en");
    expect(entry?.displayPrice).toBe(5000);
  });

  it("falls back to any language when no acceptable printing is priced", () => {
    const cardId = "card-1";
    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];
    const printings = [
      stubPrinting({ printingId: "en-unpriced", cardId, language: "EN" }),
      stubPrinting({ printingId: "sc-priced", cardId, language: "SC" }),
    ];
    const prices = stubPriceLookup({ "sc-priced": { tcgplayer: 250 } });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, ["EN"]);

    expect(result.byCardZone.get(`${cardId}:main`)?.cheapestPrinting?.id).toBe("sc-priced");
    expect(result.missingValue).toBe(250);
  });

  it("marks a partially owned card with correct shortfall", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 3, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const owned = { [printingId]: 1 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalOwned).toBe(1);
    expect(result.missingCount).toBe(2);
    expect(result.missingCards).toHaveLength(1);
    expect(result.missingCards[0]!.shortfall).toBe(2);
  });

  it("exposes the Legend's colloquial display name while keeping the bare catalog name", () => {
    const cardId = "legend-1";
    const deckCards = [
      stubDeckBuilderCard({
        cardId,
        quantity: 1,
        zone: "legend",
        cardName: "Emperor of the Sands",
        cardType: "legend",
        tags: ["Azir"],
      }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      [stubPrinting({ printingId: "printing-1", cardId })],
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.missingCards[0]!.cardName).toBe("Emperor of the Sands");
    expect(result.missingCards[0]!.displayName).toBe("Azir, Emperor of the Sands");
  });

  it("exposes the resolved printing's card slug and front image for in-app linking", () => {
    const cardId = "card-1";
    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [
      stubPrinting({
        printingId: "p1",
        cardId,
        card: { slug: "azir-emperor" },
        images: [{ imageId: "img-1" }],
      }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.missingCards[0]!.cardSlug).toBe("azir-emperor");
    expect(result.missingCards[0]!.displayPrinting?.imageId).toBe("img-1");
    expect(result.missingCards[0]!.displayPrinting?.landscape).toBe(false);
  });

  it("flags Battlefields as landscape so their art is rotated for display", () => {
    const cardId = "field-1";
    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "battlefield" })];
    const printings = [
      stubPrinting({ printingId: "p1", cardId, card: { types: ["battlefield"] } }),
    ];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.missingCards[0]!.displayPrinting?.landscape).toBe(true);
  });

  it("leaves cardSlug undefined when the card has no printings", () => {
    const cardId = "card-1";
    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];

    const result = computeDeckOwnership(
      deckCards,
      [],
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.missingCards[0]!.cardSlug).toBeUndefined();
  });

  it("marks an unowned card as fully missing", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [stubPrinting({ cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalOwned).toBe(0);
    expect(result.missingCount).toBe(2);

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.owned).toBe(0);
    expect(entry?.shortfall).toBe(2);
  });

  it("aggregates ownership across multiple printings of the same card", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 3, zone: "main" })];
    const printings = [
      stubPrinting({ printingId: "p1", cardId }),
      stubPrinting({ printingId: "p2", cardId }),
    ];
    const owned = { p1: 1, p2: 2 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalOwned).toBe(3);
    expect(result.missingCount).toBe(0);
  });

  it("distributes owned copies across zones without double-counting", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "sideboard" }),
    ];
    const printings = [stubPrinting({ printingId, cardId })];
    const owned = { [printingId]: 3 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      owned,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalNeeded).toBe(4);
    expect(result.totalOwned).toBe(3);
    expect(result.missingCount).toBe(1);
  });

  it("computes deck value from the deck row's resolved printing", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [
      stubPrinting({ printingId: "p1", cardId, language: "EN" }),
      stubPrinting({ printingId: "p2", cardId, language: "DE" }),
    ];
    const owned = { p1: 1 };
    const prices = stubPriceLookup({
      p1: { tcgplayer: 5 },
      p2: { tcgplayer: 3 },
    });

    const result = computeDeckOwnership(deckCards, printings, owned, "tcgplayer", prices, EN_FIRST);

    expect(result.deckValue).toBe(6);
    expect(result.missingValue).toBe(3);
    expect(result.asDisplayedValue).toBe(10);
    expect(result.missingAsDisplayedValue).toBe(5);
  });

  it("uses preferredPrintingId when set, even when another language is cheaper", () => {
    const cardId = "master-yi";

    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main", preferredPrintingId: "p-en" }),
    ];
    const printings = [
      stubPrinting({ printingId: "p-en", cardId, language: "EN", shortCode: "OGN-001-EN" }),
      stubPrinting({ printingId: "p-sc", cardId, language: "SC", shortCode: "OGN-001-SC" }),
    ];
    const prices = stubPriceLookup({
      "p-en": { cardtrader: 500 },
      "p-sc": { cardtrader: 100 },
    });

    const result = computeDeckOwnership(deckCards, printings, {}, "cardtrader", prices, EN_FIRST);
    const [entry] = result.missingCards;
    expect(entry?.displayPrinting).toEqual({
      id: "p-en",
      sideKey: "p-en",
      language: "EN",
      shortCode: "OGN-001-EN",
      setId: "00000000-0000-0000-0000-000000000002",
      rarity: "common",
      imageId: undefined,
      landscape: false,
    });
    expect(entry?.displayPrice).toBe(500);
    expect(result.deckValue).toBe(100);
    expect(result.asDisplayedValue).toBe(500);
  });

  it("keeps a premium pin out of the headline value", () => {
    const cardId = "legend-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "legend", preferredPrintingId: "metal" }),
    ];
    const printings = [
      stubPrinting({ printingId: "metal", cardId, language: "EN" }),
      stubPrinting({ printingId: "plain", cardId, language: "EN" }),
    ];
    const prices = stubPriceLookup({
      metal: { tcgplayer: 15_000 },
      plain: { tcgplayer: 200 },
    });

    const result = computeDeckOwnership(deckCards, printings, { plain: 1 }, "tcgplayer", prices, [
      "EN",
    ]);

    expect(result.deckValue).toBe(200);
    expect(result.asDisplayedValue).toBe(15_000);
    const entry = result.byCardZone.get(`${cardId}:legend`);
    expect(entry?.cheapestPrice).toBe(200);
    expect(entry?.displayPrice).toBe(15_000);
  });

  it("falls back to canonical (EN-preferring) printing when no preferredPrintingId", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];
    const printings = [
      stubPrinting({ printingId: "p1", cardId, language: "EN", shortCode: "OGN-001" }),
      stubPrinting({ printingId: "p2", cardId, language: "DE", shortCode: "OGN-002" }),
    ];
    const prices = stubPriceLookup({
      p1: { tcgplayer: 5 },
      p2: { tcgplayer: 3 },
    });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, EN_FIRST);
    const [entry] = result.missingCards;
    expect(entry?.displayPrinting).toEqual({
      id: "p1",
      sideKey: "p1",
      language: "EN",
      shortCode: "OGN-001",
      setId: "00000000-0000-0000-0000-000000000002",
      rarity: "common",
      imageId: undefined,
      landscape: false,
    });
    expect(entry?.displayPrice).toBe(5);
  });

  it("omits displayPrice when the resolved printing has no price on the marketplace", () => {
    const cardId = "card-1";
    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];
    const printings = [
      stubPrinting({ printingId: "p1", cardId, language: "EN", shortCode: "OGN-001" }),
      stubPrinting({ printingId: "p2", cardId, language: "SC", shortCode: "OGN-001-SC" }),
    ];
    const prices = stubPriceLookup({ p2: { tcgplayer: 3 } });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, EN_FIRST);
    const [entry] = result.missingCards;
    expect(entry?.displayPrinting?.id).toBe("p1");
    expect(entry?.displayPrice).toBeUndefined();
  });

  it("returns undefined values when no price data is available", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];
    const printings = [stubPrinting({ printingId: "p1", cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.deckValue).toBeUndefined();
    expect(result.missingValue).toBeUndefined();
  });

  it("counts the copies it cannot price beside the deck value", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "priced", quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId: "unpriced", quantity: 3, zone: "main" }),
    ];
    const printings = [
      stubPrinting({ printingId: "p-priced", cardId: "priced" }),
      stubPrinting({ printingId: "p-unpriced", cardId: "unpriced" }),
    ];
    const prices = stubPriceLookup({ "p-priced": { tcgplayer: 4 } });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, EN_FIRST);

    expect(result.deckValue).toBe(8);
    expect(result.unpricedCount).toBe(3);
    expect(result.missingUnpricedCount).toBe(3);
  });

  it("uses marketplace-specific prices when available", () => {
    const cardId = "card-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" })];
    const printings = [stubPrinting({ printingId: "p1", cardId })];
    const prices = stubPriceLookup({
      p1: { tcgplayer: 10, cardmarket: 8 },
    });

    const result = computeDeckOwnership(deckCards, printings, {}, "cardmarket", prices, EN_FIRST);

    expect(result.deckValue).toBe(8);
  });

  it("counts borrowed copies as buildable, tracked separately from owned", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 4, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const available = { [printingId]: 1 };
    const borrowed = { [printingId]: 2 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      available,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      undefined,
      borrowed,
    );

    expect(result.totalNeeded).toBe(4);
    expect(result.totalOwned).toBe(1);
    expect(result.totalBorrowed).toBe(2);
    expect(result.missingCount).toBe(1);

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.owned).toBe(1);
    expect(entry?.borrowed).toBe(2);
    expect(entry?.shortfall).toBe(1);
  });

  it("distributes borrowed copies across zones without double-claiming", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "sideboard" }),
    ];
    const printings = [stubPrinting({ printingId, cardId })];
    const borrowed = { [printingId]: 3 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      undefined,
      borrowed,
    );

    expect(result.totalBorrowed).toBe(3);
    expect(result.missingCount).toBe(1);
    expect(result.byCardZone.get(`${cardId}:main`)?.borrowed).toBe(2);
    expect(result.byCardZone.get(`${cardId}:sideboard`)?.borrowed).toBe(1);
    expect(result.byCardZone.get(`${cardId}:sideboard`)?.shortfall).toBe(1);
  });

  it("records how many borrowed copies earlier zones already took", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const result = computeDeckOwnership(
      [
        stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" }),
        stubDeckBuilderCard({ cardId, quantity: 1, zone: "sideboard" }),
      ],
      [stubPrinting({ printingId, cardId })],
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      undefined,
      { [printingId]: 2 },
    );

    expect(result.byCardZone.get(`${cardId}:main`)?.borrowedBefore).toBe(0);
    expect(result.byCardZone.get(`${cardId}:sideboard`)?.borrowedBefore).toBe(1);
  });

  it("hands each zone its own share of the lock reasons", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const result = computeDeckOwnership(
      [
        stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" }),
        stubDeckBuilderCard({ cardId, quantity: 1, zone: "sideboard" }),
      ],
      [stubPrinting({ printingId, cardId })],
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      { [printingId]: 2 },
      undefined,
      { loaned: { [printingId]: 1 }, reserved: {}, excluded: { [printingId]: 1 } },
    );

    const main = result.byCardZone.get(`${cardId}:main`);
    const side = result.byCardZone.get(`${cardId}:sideboard`);
    expect([main?.lockedLoaned, main?.lockedExcluded]).toEqual([1, 0]);
    expect([side?.lockedLoaned, side?.lockedExcluded]).toEqual([0, 1]);
  });

  it("reports locked copies per zone, apart from missing ones", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 4, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const available = { [printingId]: 2 };
    const locked = { [printingId]: 2 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      available,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      locked,
    );

    expect(result.totalNeeded).toBe(4);
    expect(result.totalOwned).toBe(2);
    expect(result.totalLocked).toBe(2);
    expect(result.missingCount).toBe(0);
    expect(result.missingCards).toEqual([]);

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.owned).toBe(2);
    expect(entry?.shortfall).toBe(2);
    expect(entry?.unowned).toBe(0);
    expect(entry?.locked).toBe(2);
  });

  it("prices only the copies the user does not own", () => {
    const deckCards = [stubDeckBuilderCard({ cardId: "card-1", quantity: 3, zone: "main" })];
    const printings = [stubPrinting({ printingId: "printing-1", cardId: "card-1" })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      stubPriceLookup({ "printing-1": { tcgplayer: 100 } }),
      EN_FIRST,
      { "printing-1": 2 },
    );

    expect(result.missingValue).toBe(100);
    expect(result.missingCards.map((card) => card.unowned)).toEqual([1]);
  });

  it("caps locked count at the remaining shortfall", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 3, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const available = { [printingId]: 2 };
    const locked = { [printingId]: 4 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      available,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      locked,
    );

    expect(result.totalLocked).toBe(1);
    expect(result.byCardZone.get(`${cardId}:main`)?.locked).toBe(1);
  });

  it("distributes locked copies across zones after available is exhausted", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "sideboard" }),
    ];
    const printings = [stubPrinting({ printingId, cardId })];
    const available = { [printingId]: 1 };
    const locked = { [printingId]: 2 };

    const result = computeDeckOwnership(
      deckCards,
      printings,
      available,
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      locked,
    );

    expect(result.totalOwned).toBe(1);
    expect(result.totalLocked).toBe(2);
    expect(result.missingCount).toBe(1);
    expect(result.requiredZoneMissing).toBe(0);
    expect(result.sideboardMissing).toBe(1);

    const main = result.byCardZone.get(`${cardId}:main`);
    const side = result.byCardZone.get(`${cardId}:sideboard`);
    expect(main?.owned).toBe(1);
    expect(main?.locked).toBe(1);
    expect(side?.owned).toBe(0);
    expect(side?.locked).toBe(1);
  });

  it("defaults locked to 0 when no locked map is supplied", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { [printingId]: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalLocked).toBe(0);
    expect(result.byCardZone.get(`${cardId}:main`)?.locked).toBe(0);
  });

  it("annotates the shortfall with incoming copies without reducing it", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 3, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { [printingId]: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      undefined,
      undefined,
      undefined,
      { [printingId]: 2 },
    );

    expect(result.missingCount).toBe(2);
    expect(result.totalIncoming).toBe(2);
    expect(result.byCardZone.get(`${cardId}:main`)?.shortfall).toBe(2);
    expect(result.byCardZone.get(`${cardId}:main`)?.incoming).toBe(2);
  });

  it("caps incoming at the shortfall locked has not already explained", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 4, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { [printingId]: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      { [printingId]: 2 },
      undefined,
      undefined,
      { [printingId]: 2 },
    );

    const entry = result.byCardZone.get(`${cardId}:main`);
    expect(entry?.shortfall).toBe(3);
    expect(entry?.locked).toBe(2);
    expect(entry?.incoming).toBe(1);
    expect((entry?.locked ?? 0) + (entry?.incoming ?? 0)).toBeLessThanOrEqual(
      entry?.shortfall ?? 0,
    );
  });

  it("distributes incoming copies across zones without double-claiming", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId, quantity: 2, zone: "sideboard" }),
    ];
    const printings = [stubPrinting({ printingId, cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
      undefined,
      undefined,
      undefined,
      { [printingId]: 2 },
    );

    expect(result.totalIncoming).toBe(2);
    expect(result.missingCount).toBe(4);
    expect(result.byCardZone.get(`${cardId}:main`)?.incoming).toBe(2);
    expect(result.byCardZone.get(`${cardId}:sideboard`)?.incoming).toBe(0);
  });

  it("leaves the missing value untouched by incoming copies", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];
    const prices = stubPriceLookup({ [printingId]: { tcgplayer: 250 } });

    const result = computeDeckOwnership(
      deckCards,
      printings,
      {},
      "tcgplayer",
      prices,
      EN_FIRST,
      undefined,
      undefined,
      undefined,
      { [printingId]: 2 },
    );

    expect(result.missingValue).toBe(500);
  });

  it("defaults incoming to 0 when no incoming map is supplied", () => {
    const cardId = "card-1";
    const printingId = "printing-1";

    const deckCards = [stubDeckBuilderCard({ cardId, quantity: 2, zone: "main" })];
    const printings = [stubPrinting({ printingId, cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { [printingId]: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.totalIncoming).toBe(0);
    expect(result.byCardZone.get(`${cardId}:main`)?.incoming).toBe(0);
  });

  it("handles multiple cards with mixed ownership", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "a", cardName: "Alpha", quantity: 3, zone: "main" }),
      stubDeckBuilderCard({ cardId: "b", cardName: "Beta", quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId: "c", cardName: "Gamma", quantity: 1, zone: "sideboard" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pa", cardId: "a" }),
      stubPrinting({ printingId: "pb", cardId: "b" }),
      stubPrinting({ printingId: "pc", cardId: "c" }),
    ];
    const owned = { pa: 3, pb: 0 };
    const prices = stubPriceLookup({
      pa: { tcgplayer: 1 },
      pb: { tcgplayer: 5 },
      pc: { tcgplayer: 2 },
    });

    const result = computeDeckOwnership(deckCards, printings, owned, "tcgplayer", prices, EN_FIRST);

    expect(result.totalNeeded).toBe(6);
    expect(result.totalOwned).toBe(3);
    expect(result.missingCount).toBe(3);
    expect(result.missingCards).toHaveLength(2);
    expect(result.deckValue).toBe(15);
    expect(result.missingValue).toBe(12);
  });

  it("splits deck value into main deck and sideboard", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "l", quantity: 1, zone: "legend" }),
      stubDeckBuilderCard({ cardId: "a", quantity: 3, zone: "main" }),
      stubDeckBuilderCard({ cardId: "s", quantity: 2, zone: "sideboard" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pl", cardId: "l" }),
      stubPrinting({ printingId: "pa", cardId: "a" }),
      stubPrinting({ printingId: "ps", cardId: "s" }),
    ];
    const prices = stubPriceLookup({
      pl: { tcgplayer: 20 },
      pa: { tcgplayer: 4 },
      ps: { tcgplayer: 3 },
    });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, EN_FIRST);

    expect(result.mainValue).toBe(32);
    expect(result.sideboardValue).toBe(6);
    expect(result.deckValue).toBe(38);
  });

  it("sums missing value across main deck and sideboard", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "l", quantity: 1, zone: "legend" }),
      stubDeckBuilderCard({ cardId: "a", quantity: 3, zone: "main" }),
      stubDeckBuilderCard({ cardId: "s", quantity: 2, zone: "sideboard" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pl", cardId: "l" }),
      stubPrinting({ printingId: "pa", cardId: "a" }),
      stubPrinting({ printingId: "ps", cardId: "s" }),
    ];
    const prices = stubPriceLookup({
      pl: { tcgplayer: 20 },
      pa: { tcgplayer: 4 },
      ps: { tcgplayer: 3 },
    });

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { pl: 1, pa: 1 },
      "tcgplayer",
      prices,
      EN_FIRST,
    );

    expect(result.missingValue).toBe(14);
  });

  it("reports a zero sideboard value when the deck has no sideboard", () => {
    const deckCards = [stubDeckBuilderCard({ cardId: "a", quantity: 2, zone: "main" })];
    const printings = [stubPrinting({ printingId: "pa", cardId: "a" })];
    const prices = stubPriceLookup({ pa: { tcgplayer: 7 } });

    const result = computeDeckOwnership(deckCards, printings, {}, "tcgplayer", prices, EN_FIRST);

    expect(result.mainValue).toBe(14);
    expect(result.sideboardValue).toBe(0);
  });

  it("leaves overflow out of every ownership and value total", () => {
    const deckCards = [
      stubDeckBuilderCard({ cardId: "a", cardName: "Alpha", quantity: 2, zone: "main" }),
      stubDeckBuilderCard({ cardId: "z", cardName: "Zed", quantity: 4, zone: "overflow" }),
    ];
    const printings = [
      stubPrinting({ printingId: "pa", cardId: "a" }),
      stubPrinting({ printingId: "pz", cardId: "z" }),
    ];
    const prices = stubPriceLookup({
      pa: { tcgplayer: 10 },
      pz: { tcgplayer: 50 },
    });

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { pa: 1, pz: 1 },
      "tcgplayer",
      prices,
      EN_FIRST,
      { pz: 1 },
      { pz: 1 },
    );

    expect(result.totalNeeded).toBe(2);
    expect(result.totalOwned).toBe(1);
    expect(result.totalLocked).toBe(0);
    expect(result.totalBorrowed).toBe(0);
    expect(result.missingCount).toBe(1);
    expect(result.missingCards.map((entry) => entry.cardName)).toEqual(["Alpha"]);
    expect(result.deckValue).toBe(20);
    expect(result.mainValue).toBe(20);
    expect(result.missingValue).toBe(10);
  });

  it("still exposes a per-row entry for overflow cards", () => {
    const deckCards = [stubDeckBuilderCard({ cardId: "z", quantity: 2, zone: "overflow" })];
    const printings = [stubPrinting({ printingId: "pz", cardId: "z" })];
    const prices = stubPriceLookup({ pz: { tcgplayer: 9 } });

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { pz: 2 },
      "tcgplayer",
      prices,
      EN_FIRST,
    );

    const entry = result.byCardZone.get("z:overflow");
    expect(entry?.owned).toBe(2);
    expect(entry?.displayPrice).toBe(9);
    expect(result.deckValue).toBeUndefined();
  });

  it("does not let an overflow copy claim ownership away from the main deck", () => {
    const cardId = "card-1";
    const deckCards = [
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "overflow" }),
      stubDeckBuilderCard({ cardId, quantity: 1, zone: "main" }),
    ];
    const printings = [stubPrinting({ printingId: "p1", cardId })];

    const result = computeDeckOwnership(
      deckCards,
      printings,
      { p1: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      EN_FIRST,
    );

    expect(result.byCardZone.get(`${cardId}:main`)?.owned).toBe(1);
    expect(result.byCardZone.get(`${cardId}:overflow`)?.owned).toBe(0);
    expect(result.totalOwned).toBe(1);
    expect(result.missingCount).toBe(0);
  });
});

describe("computeDeckOwnership (source-level regression)", () => {
  it("does not carry a `use memo` directive", () => {
    const source = readFileSync(path.resolve(__dirname, "./use-deck-ownership.ts"), "utf-8");
    const body = /export function computeDeckOwnership[\s\S]+?^\}/mu.exec(source);
    expect(body, "computeDeckOwnership body not found").not.toBeNull();
    // Strip line comments so the comment referencing `"use memo"` doesn't
    // trip the guard.
    const withoutComments = body![0].replaceAll(/\/\/.*$/gmu, "");
    expect(withoutComments).not.toMatch(/^\s*["']use memo["']\s*;/mu);
  });
});

describe("lockedReasonText", () => {
  it("words a single locked copy with its reason", () => {
    expect(lockedReasonText(stubCardOwnership({ locked: 1, lockedExcluded: 1 }))).toBe(
      "You have 1 copy in a collection that's excluded from deck building.",
    );
    expect(lockedReasonText(stubCardOwnership({ locked: 1, lockedLoaned: 1 }))).toBe(
      "You have 1 copy out on loan.",
    );
    expect(lockedReasonText(stubCardOwnership({ locked: 1, lockedReserved: 1 }))).toBe(
      "You have 1 copy reserved for a trade.",
    );
  });

  it("joins multiple reasons and pluralizes the count", () => {
    expect(
      lockedReasonText(stubCardOwnership({ locked: 2, lockedLoaned: 1, lockedExcluded: 1 })),
    ).toBe(
      "You have 2 copies that are out on loan or in a collection that's excluded from deck building.",
    );
  });

  it("falls back to a generic reason when the breakdown is empty", () => {
    expect(lockedReasonText(stubCardOwnership({ locked: 1 }))).toBe(
      "You have 1 copy you can't build with right now.",
    );
  });

  it("words one copy when a per-copy row asks for it", () => {
    expect(lockedReasonText(stubCardOwnership({ locked: 3, lockedLoaned: 3 }), 1)).toBe(
      "You have 1 copy out on loan.",
    );
  });
});

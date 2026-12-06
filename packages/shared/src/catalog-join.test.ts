import { afterEach, describe, expect, it, vi } from "vitest";

import {
  catalogRefResolver,
  catalogValueSides,
  joinCatalog,
  joinCatalogPrintings,
  printingFromEntry,
  printingValueSides,
} from "./catalog-join";
import { PRINTING_LEVEL_FIELDS } from "./catalog-printing-fields.js";
import { makeCatalogReference } from "./test-factories.js";
import type { CatalogPrintingResponse, CatalogResponse } from "./types/api/catalog.js";
import type { Card } from "./types/catalog.js";

const CARD_ID = "00000000-0000-0000-0000-000000000001";
const SET_ID = "00000000-0000-0000-0000-0000000000a1";

function card(overrides: Partial<CatalogResponse["cards"][string]> = {}) {
  return {
    slug: "SET1-001",
    name: "Test Card",
    types: ["unit"],
    superTypes: [],
    domains: ["fury"],
    tokenCardIds: [],
    energy: 3,
    might: 2,
    power: 4,
    keywords: [],
    tags: [],
    mightBonus: 0,
    maxCopiesOverride: null,
    errata: null,
    bans: [],
    ...overrides,
  } as CatalogResponse["cards"][string];
}

function printingValue(overrides: Partial<CatalogResponse["printings"][string]> = {}) {
  return {
    cardId: CARD_ID,
    shortCode: "SET1-001",
    setId: SET_ID,
    rarity: "common",
    artVariant: "normal",
    isSigned: false,
    markers: [],
    distributionChannels: [],
    finish: "normal",
    size: "standard",
    images: [],
    artist: "Jane Doe",
    publicCode: "ABCD",
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    printedName: null,
    printedYear: null,
    comment: null,
    language: "EN",
    canonicalRank: 0,
    ...overrides,
  } as CatalogResponse["printings"][string];
}

function catalog(overrides: Partial<CatalogResponse> = {}): CatalogResponse {
  return {
    sets: [
      {
        id: SET_ID,
        slug: "OGN",
        name: "Origins",
        releases: { EN: { releasedAt: "2020-01-01", precision: "day" } },
        setType: "main",
      },
    ],
    cards: { [CARD_ID]: card() },
    printings: { "printing-1": printingValue() },
    ...makeCatalogReference(),
    ...overrides,
  } as CatalogResponse;
}

const GOLD_ID = "00000000-0000-0000-0000-000000000002";

describe("joinCatalog foil twins", () => {
  it("passes the server's hasFoilTwin through", () => {
    const { printings } = joinCatalog(
      catalog({
        printings: {
          "printing-normal": printingValue({ hasFoilTwin: true }),
          "printing-foil": printingValue({ finish: "foil" }),
        },
      }),
    );
    expect(printings.map((p) => [p.printingId, p.hasFoilTwin])).toEqual([
      ["printing-normal", true],
      ["printing-foil", undefined],
    ]);
  });
});

describe("catalogValueSides", () => {
  it("gives side 2 exactly the printing-level fields of side 1 plus its own face fields", () => {
    const {
      size: _size,
      comment: _comment,
      distributionChannels: _channels,
      ...goldFace
    } = printingValue({ cardId: GOLD_ID, shortCode: "SET1-T05" });
    const value = printingValue({
      hasFoilTwin: true,
      comment: "Bundle exclusive",
      citations: [{ id: "c1", label: "Source", sourceUrl: null }],
      fallbackArtMode: "none",
      side2: { ...goldFace, faceId: "face-gold" },
    });
    const { side2, faceId: _faceId, ...side1 } = value;
    const [, second] = catalogValueSides("printing-1", value);
    const inherited = Object.keys(second!).filter((key) => !(key in side2!));
    expect(inherited.toSorted()).toEqual(
      PRINTING_LEVEL_FIELDS.filter((key) => key in side1).toSorted(),
    );
    expect(second).not.toHaveProperty("fallbackArtMode");
  });

  it("defaults side 1's faceId to the printing id", () => {
    const [first] = catalogValueSides("printing-1", printingValue());
    expect(first!.faceId).toBe("printing-1");
  });
});

describe("joinCatalogPrintings double-sided", () => {
  function doubleSided(side2CardId: string) {
    return catalog({
      cards: {
        [CARD_ID]: card({ name: "Bird", slug: "bird" }),
        [GOLD_ID]: card({ name: "Gold", slug: "gold" }),
      },
      printings: {
        "printing-1": printingValue({
          images: [{ imageId: "img-bird" }],
          side2: {
            ...printingValue({ cardId: side2CardId, shortCode: "SET1-T05" }),
            faceId: "face-gold",
            images: [{ imageId: "img-gold" }],
          },
        }),
      },
    } as Partial<CatalogResponse>);
  }

  it("expands a double-sided printing into one entry per side", () => {
    const sides = joinCatalogPrintings(doubleSided(GOLD_ID));
    expect(sides.map((side) => [side.printingId, side.side, side.cardId])).toEqual([
      ["printing-1", 1, CARD_ID],
      ["printing-1", 2, GOLD_ID],
    ]);
  });

  it("gives each side its own printed attributes and the physical ones of the printing", () => {
    const [bird, gold] = joinCatalogPrintings(doubleSided(GOLD_ID));
    expect(gold!.shortCode).toBe("SET1-T05");
    expect(gold!.images).toEqual([{ imageId: "img-gold" }]);
    expect(gold!.size).toBe(bird!.size);
    expect(gold!.card.name).toBe("Gold");
  });

  it("does not give side 2 the fallback art pinned on side 1", () => {
    const { side2, ...rest } = doubleSided(GOLD_ID).printings["printing-1"]!;
    const [bird, gold] = joinCatalogPrintings(
      catalog({
        cards: doubleSided(GOLD_ID).cards,
        printings: {
          "printing-1": {
            ...rest,
            fallbackArtMode: "pinned",
            fallbackImageId: "img-pinned",
            side2: { ...side2!, images: [] },
          },
        },
      } as Partial<CatalogResponse>),
    );
    expect(bird!.fallbackArtMode).toBe("pinned");
    expect(gold!.fallbackArtMode).toBeUndefined();
    expect(gold!.fallbackImageId).toBeUndefined();
  });

  it("names the other side on each entry", () => {
    const [bird, gold] = joinCatalogPrintings(doubleSided(GOLD_ID));
    expect(bird!.pairedSide).toEqual({
      faceId: "face-gold",
      cardId: GOLD_ID,
      cardName: "Gold",
      cardSlug: "gold",
      shortCode: "SET1-T05",
      imageId: "img-gold",
      finish: "normal",
      artVariant: "normal",
      isSigned: false,
      markers: [],
    });
    expect(gold!.pairedSide).toMatchObject({
      faceId: "printing-1",
      cardId: CARD_ID,
      cardName: "Bird",
    });
  });

  it("names a legend on the other side the way players do", () => {
    const base = doubleSided(GOLD_ID);
    const [bird] = joinCatalogPrintings({
      ...base,
      cards: {
        ...base.cards,
        [GOLD_ID]: card({
          name: "Emperor of the Sands",
          slug: "azir",
          types: ["legend"],
          tags: ["Azir"],
        }),
      },
    });
    expect(bird!.pairedSide?.cardName).toBe("Azir, Emperor of the Sands");
  });

  it("marks the other side landscape when it is a battlefield", () => {
    const base = doubleSided(GOLD_ID);
    const [bird, gold] = joinCatalogPrintings({
      ...base,
      cards: {
        ...base.cards,
        [GOLD_ID]: card({ name: "Brush", slug: "brush", types: ["battlefield"] }),
      },
    });
    expect(bird!.pairedSide?.isLandscape).toBe(true);
    expect(gold!.pairedSide).not.toHaveProperty("isLandscape");
  });

  it("carries the other side's printed name only when it differs from the card name", () => {
    const base = doubleSided(GOLD_ID);
    const { side2, ...side1 } = base.printings["printing-1"]!;
    const withNames = (printedName: string) =>
      joinCatalogPrintings({
        ...base,
        printings: { "printing-1": { ...side1, side2: { ...side2!, printedName } } },
      })[0]!.pairedSide;
    expect(withNames("Or")).toMatchObject({ cardName: "Gold", printedName: "Or" });
    expect(withNames("Gold")).not.toHaveProperty("printedName");
  });

  it("keeps a printing with the same card on both sides as two entries of that card", () => {
    const sides = joinCatalogPrintings(doubleSided(CARD_ID));
    expect(sides.map((side) => side.cardId)).toEqual([CARD_ID, CARD_ID]);
  });

  it("leaves a single-sided printing without pairedSide", () => {
    const [printing] = joinCatalogPrintings(catalog());
    expect(printing!.side).toBe(1);
    expect(printing).not.toHaveProperty("pairedSide");
  });
});

describe("joinCatalogPrintings", () => {
  it("restores the map key as the printing id", () => {
    const [printing] = joinCatalogPrintings(catalog());
    expect(printing!.printingId).toBe("printing-1");
  });

  it("attaches the parent set's slug and the printing's card", () => {
    const [printing] = joinCatalogPrintings(catalog());
    expect(printing!.setSlug).toBe("OGN");
    expect(printing!.card.name).toBe("Test Card");
  });

  it("marks a printing released when its language has a past release date", () => {
    const [printing] = joinCatalogPrintings(catalog());
    expect(printing!.setReleased).toBe(true);
  });

  it("resolves release per printing language, not per set", () => {
    const joined = joinCatalogPrintings(
      catalog({
        sets: [
          {
            id: SET_ID,
            slug: "OGN",
            name: "Origins",
            releases: {
              EN: { releasedAt: "2020-01-01", precision: "day" },
              FR: { releasedAt: "2999-01-01", precision: "day" },
            },
            setType: "main",
          },
        ],
        printings: {
          en: printingValue({ language: "EN" }),
          fr: printingValue({ language: "FR" }),
        },
      } as Partial<CatalogResponse>),
    );
    expect(joined.find((p) => p.printingId === "en")?.setReleased).toBe(true);
    expect(joined.find((p) => p.printingId === "fr")?.setReleased).toBe(false);
    expect(joined.find((p) => p.printingId === "en")?.setReleasedAt).toBe("2020-01-01");
    expect(joined.find((p) => p.printingId === "fr")?.setReleasedAt).toBe("2999-01-01");
  });

  it("records the card's sets and languages and marks later sets as reprints", () => {
    const later = "00000000-0000-0000-0000-0000000000b2";
    const joined = joinCatalogPrintings(
      catalog({
        sets: [
          {
            id: SET_ID,
            slug: "OGN",
            name: "Origins",
            releases: { EN: { releasedAt: "2025-10-31", precision: "day" } },
            setType: "main",
          },
          {
            id: later,
            slug: "SFD",
            name: "Spiritforged",
            releases: { EN: { releasedAt: "2026-02-13", precision: "day" } },
            setType: "main",
          },
        ],
        printings: {
          first: printingValue({ language: "EN" }),
          again: printingValue({ setId: later, language: "FR", shortCode: "SFD-001" }),
        },
      } as Partial<CatalogResponse>),
    );
    const first = joined.find((p) => p.printingId === "first");
    const again = joined.find((p) => p.printingId === "again");
    expect(first?.cardSetSlugs).toEqual(["OGN", "SFD"]);
    expect(first?.cardLanguages).toEqual(["EN", "FR"]);
    expect(first?.isReprint).toBeUndefined();
    expect(again?.isReprint).toBe(true);
  });

  it("treats a language with no release entry as unreleased", () => {
    const joined = joinCatalogPrintings(
      catalog({ printings: { de: printingValue({ language: "DE" }) } } as Partial<CatalogResponse>),
    );
    expect(joined[0]!.setReleased).toBe(false);
    expect(joined[0]!.setReleasedAt).toBeUndefined();
  });

  it("drops a printing whose set is absent from the payload", () => {
    const joined = joinCatalogPrintings(
      catalog({
        printings: { orphan: printingValue({ setId: "missing-set" }) },
      } as Partial<CatalogResponse>),
    );
    expect(joined).toEqual([]);
  });

  it("drops a printing whose card is absent from the payload", () => {
    const joined = joinCatalogPrintings(
      catalog({
        printings: { orphan: printingValue({ cardId: "missing-card" }) },
      } as Partial<CatalogResponse>),
    );
    expect(joined).toEqual([]);
  });

  it("returns an empty array for a catalog with no printings", () => {
    expect(joinCatalogPrintings(catalog({ printings: {} }))).toEqual([]);
  });

  it("carries the wire value's own fields through untouched", () => {
    const [printing] = joinCatalogPrintings(
      catalog({
        printings: { p: printingValue({ canonicalRank: 42, artist: "Someone Else" }) },
      } as Partial<CatalogResponse>),
    );
    expect(printing!.canonicalRank).toBe(42);
    expect(printing!.artist).toBe("Someone Else");
  });
});

describe("joinCatalog", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const ban = {
    formatId: "standard",
    formatName: "Standard",
    bannedAt: "2026-09-18",
    reason: null,
  };

  it("shows a ban as upcoming until its start day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-17T23:59:00.000Z"));
    const { printings } = joinCatalog(catalog({ cards: { [CARD_ID]: card({ bans: [ban] }) } }));
    expect(printings[0]!.card.bans).toEqual([]);
    expect(printings[0]!.card.upcomingBans).toEqual([ban]);
  });

  it("counts a ban as in effect from its start day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-18T00:00:00.000Z"));
    const { printings } = joinCatalog(catalog({ cards: { [CARD_ID]: card({ bans: [ban] }) } }));
    expect(printings[0]!.card.bans).toEqual([ban]);
    expect(printings[0]!.card.upcomingBans).toEqual([]);
  });

  it("gives every printing of a card the card object from cardsById", () => {
    const { cardsById, printings } = joinCatalog(
      catalog({ printings: { "printing-1": printingValue(), "printing-2": printingValue() } }),
    );
    expect(printings[0]!.card).toBe(cardsById[CARD_ID]);
    expect(printings[1]!.card).toBe(cardsById[CARD_ID]);
  });
});

const PROMO = { id: "m-1", slug: "promo", label: "Promo", description: null };

function channelDef(id: string, slug: string, label: string, parentId: string | null) {
  return {
    id,
    slug,
    label,
    description: null,
    kind: "event" as const,
    parentId,
    childrenLabel: null,
  };
}

const ROOT = channelDef("ch-root", "events", "Events", null);
const MID = channelDef("ch-mid", "nexus-night", "Nexus Night", "ch-root");
const LEAF = channelDef("ch-leaf", "top-8", "Top 8", "ch-mid");

describe("catalogRefResolver", () => {
  const resolve = catalogRefResolver({ markers: [PROMO], distributionChannels: [ROOT, MID, LEAF] });

  it("resolves marker slugs in order and drops unknown ones", () => {
    expect(resolve.markers(["promo", "retired"])).toEqual([PROMO]);
  });

  it("resolves a channel with its note and ancestor labels, root first", () => {
    expect(resolve.channels([{ channel: "top-8", note: "Season 1" }])).toEqual([
      {
        channel: LEAF,
        distributionNote: "Season 1",
        ancestorLabels: ["Events", "Nexus Night"],
        ancestorSlugs: ["events", "nexus-night"],
      },
    ]);
  });

  it("gives a channel without a note a null note and a root no ancestors", () => {
    expect(resolve.channels([{ channel: "events" }])).toEqual([
      { channel: ROOT, distributionNote: null, ancestorLabels: [], ancestorSlugs: [] },
    ]);
  });

  it("drops a reference to an unknown channel", () => {
    expect(resolve.channels([{ channel: "gone" }])).toEqual([]);
  });

  it("stops walking a parent cycle", () => {
    const a = channelDef("a", "a", "A", "b");
    const b = channelDef("b", "b", "B", "a");
    const cyclic = catalogRefResolver({ markers: [], distributionChannels: [a, b] });
    expect(cyclic.channels([{ channel: "a" }])[0]?.ancestorLabels).toHaveLength(32);
  });
});

describe("printingValueSides", () => {
  it("flattens each value into rows that name their printing and side, with no card join", () => {
    const rows = printingValueSides({
      "printing-1": printingValue({ slug: "en-set1-001-normal" }),
      "printing-2": printingValue({
        faceId: "face-a",
        side2: { ...printingValue(), faceId: "face-b", cardId: "card-2", markers: [] },
      }),
    });
    expect(rows.map((row) => [row.printingId, row.side, row.faceId])).toEqual([
      ["printing-1", 1, "printing-1"],
      ["printing-2", 1, "face-a"],
      ["printing-2", 2, "face-b"],
    ]);
    expect(rows[0]?.slug).toBe("en-set1-001-normal");
    expect(rows[2]).not.toHaveProperty("side2");
  });
});

describe("joinCatalog references", () => {
  it("joins printings with resolved markers and channels", () => {
    const { printings } = joinCatalog(
      catalog({
        printings: {
          "printing-1": printingValue({
            markers: ["promo"],
            distributionChannels: [{ channel: "nexus-night", note: "Top 8" }],
          }),
        },
        ...makeCatalogReference({ markers: [PROMO], distributionChannels: [ROOT, MID] }),
      }),
    );
    expect(printings[0]?.markers).toEqual([PROMO]);
    expect(printings[0]?.distributionChannels).toEqual([
      {
        channel: MID,
        distributionNote: "Top 8",
        ancestorLabels: ["Events"],
        ancestorSlugs: ["events"],
      },
    ]);
  });
});

describe("printingFromEntry", () => {
  const joined = { card: {} as Card, setSlug: "set1", setReleased: true };
  const paired = {
    faceId: "face-b",
    cardId: "card-2",
    cardName: "Buff",
    cardSlug: "buff",
    shortCode: "SET1-T02",
  };

  it("reads the wire's otherSide as the paired side and drops the sides list", () => {
    const entry = {
      ...printingValue(),
      printingId: "printing-1",
      faceId: "face-a",
      side: 1,
      otherSide: paired,
      sides: [
        { side: 1, faceId: "face-a", cardId: CARD_ID, shortCode: "SET1-001" },
        { side: 2, faceId: "face-b", cardId: "card-2", shortCode: "SET1-T02" },
      ],
    } as unknown as CatalogPrintingResponse;

    const printing = printingFromEntry(entry, joined);

    expect(printing.pairedSide).toEqual(paired);
    expect(printing).not.toHaveProperty("otherSide");
    expect(printing).not.toHaveProperty("sides");
    expect(printing.setSlug).toBe("set1");
  });

  it("leaves a single-sided entry without a paired side", () => {
    const entry = {
      ...printingValue(),
      printingId: "printing-1",
      faceId: "printing-1",
      side: 1,
    } as unknown as CatalogPrintingResponse;

    expect(printingFromEntry(entry, joined)).not.toHaveProperty("pairedSide");
  });
});

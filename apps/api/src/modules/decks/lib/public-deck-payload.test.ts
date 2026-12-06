import {
  catalogCardResponseSchema,
  catalogPrintingResponseSchema,
} from "@openrift/shared/response-schemas";
import { WellKnown } from "@openrift/shared/well-known";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import { buildPublicDeckDetail } from "./public-deck-payload.js";
import type { SharedDeckRow } from "./public-deck-payload.js";

const CARD_ID = "c0000000-0001-4000-a000-000000000001";
const TOKEN_CARD_ID = "c0000000-0001-4000-a000-000000000002";
const OTHER_CARD_ID = "c0000000-0001-4000-a000-000000000003";

const DECK: SharedDeckRow = {
  deck: {
    id: "d0000000-0001-4000-a000-000000000001",
    userId: "meta-archive",
    name: "Kennen Tempo",
    description: null,
    format: "constructed",
    formatConfig: null,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    updatedAt: new Date("2026-08-01T00:00:00.000Z"),
    oddsConfig: null,
    coverCardId: null,
    coverFaceId: null,
    coverPosition: null,
    links: [],
    isPublic: true,
    shareToken: "tok-1",
  } as any,
  ownerName: "Archive",
  ownerEmail: "archive@example.invalid",
};

const SET = {
  id: "s0000000-0001-4000-a000-000000000001",
  slug: "OGN",
  name: "Origins",
  setType: "main",
  releases: { EN: { releasedAt: "2025-10-31", precision: "day" } },
};

function cardRow(id: string, tokenCardIds: string[] = []) {
  return {
    id,
    name: "Kennen",
    slug: "kennen",
    types: ["unit"],
    superTypes: [],
    domains: ["fury"],
    tags: [],
    keywords: [],
    maxCopiesOverride: null,
    additionalLegendCount: null,
    mightBonus: null,
    energy: 3,
    might: 2,
    power: 1,
    tokenCardIds,
    numberedSetSlugs: [],
  };
}

function printingRow(id: string, cardId: string) {
  return {
    printingId: id,
    side: 1,
    faceId: id,
    pairedSide: null,
    cardId,
    setId: "s0000000-0001-4000-a000-000000000001",
    shortCode: "OGN-202",
    rarity: "rare",
    artVariant: "standard",
    isSigned: false,
    isOvernumbered: false,
    finish: "non-foil",
    size: "standard",
    artist: "Kudos Productions",
    publicCode: "OGN-202/298",
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    printedName: null,
    printedYear: 2025,
    language: "EN",
    markerSlugs: [],
    comment: null,
    canonicalRank: 1,
    fallbackArtMode: "auto",
    fallbackImageId: null,
  };
}

/** The `printings` mock returns them all regardless of ids asked for; assert via `printingsByCardIds` call args. */
function repos(options: {
  cards: ReturnType<typeof cardRow>[];
  printings: ReturnType<typeof printingRow>[];
  printingsByCardIds?: ReturnType<typeof vi.fn>;
  deckCards?: { cardId: string; zone: string; quantity: number; preferredPrintingId: null }[];
  bans?: {
    cardId: string;
    formatId: string;
    formatName: string;
    circuit: null;
    bannedAt: string;
    unbannedAt: null;
    reason: null;
  }[];
}): Repos {
  const printingsByCardIds =
    options.printingsByCardIds ?? vi.fn(() => Promise.resolve(options.printings));
  return {
    decks: {
      cardsForDeck: vi.fn(() =>
        Promise.resolve(
          options.deckCards ?? [
            { cardId: CARD_ID, zone: "main", quantity: 3, preferredPrintingId: null },
          ],
        ),
      ),
    },
    deckPlans: { getForDeck: vi.fn(() => Promise.resolve({ plan: null, matchups: [] })) },
    catalog: {
      sets: vi.fn(() => Promise.resolve([SET])),
      cardsByIds: vi.fn(() => Promise.resolve(options.cards)),
      cardBansByCardIds: vi.fn(() => Promise.resolve(options.bans ?? [])),
      cardErrataByCardIds: vi.fn(() => Promise.resolve([])),
      printingsByCardIds,
      printingImagesByCardIds: vi.fn(() => Promise.resolve([])),
      markersList: vi.fn(() => Promise.resolve([])),
    },
    canonicalPrintings: {
      resolvePrintingMetaForRows: vi.fn(() =>
        Promise.resolve([{ resolvedPrintingId: null, shortCode: null, imageId: null }]),
      ),
    },
    customTags: { assignmentsForCardIds: vi.fn(() => Promise.resolve(new Map())) },
    distributionChannels: {
      listForPrintingIds: vi.fn(() => Promise.resolve([])),
      listAll: vi.fn(() => Promise.resolve([])),
    },
    printingCitations: { listForPrintingIds: vi.fn(() => Promise.resolve([])) },
  } as any;
}

describe("buildPublicDeckDetail", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("carries every printing of the deck's cards and of the tokens they create", async () => {
    const printingsByCardIds = vi.fn(() =>
      Promise.resolve([
        printingRow("p-1", CARD_ID),
        printingRow("p-2", CARD_ID),
        printingRow("p-3", TOKEN_CARD_ID),
      ]),
    );

    const payload = await buildPublicDeckDetail(
      repos({
        cards: [cardRow(CARD_ID, [TOKEN_CARD_ID])],
        printings: [],
        printingsByCardIds,
      }),
      DECK,
    );

    expect(printingsByCardIds).toHaveBeenCalledWith([CARD_ID, TOKEN_CARD_ID]);
    expect(payload.catalog.printings.map((printing) => printing.printingId)).toEqual([
      "p-1",
      "p-2",
      "p-3",
    ]);
    expect(payload.catalog.printings[0]).toMatchObject({ cardId: CARD_ID, shortCode: "OGN-202" });
  });

  it("asks for no card the deck does not reference", async () => {
    const printingsByCardIds = vi.fn(() => Promise.resolve([]));

    await buildPublicDeckDetail(
      repos({ cards: [cardRow(CARD_ID)], printings: [], printingsByCardIds }),
      DECK,
    );

    expect(printingsByCardIds).toHaveBeenCalledWith([CARD_ID]);
    expect(printingsByCardIds).not.toHaveBeenCalledWith(expect.arrayContaining([OTHER_CARD_ID]));
  });

  it("leaves the owner's overflow out of the shared deck", async () => {
    const printingsByCardIds = vi.fn(() => Promise.resolve([]));

    const payload = await buildPublicDeckDetail(
      repos({
        cards: [cardRow(CARD_ID)],
        printings: [],
        printingsByCardIds,
        deckCards: [
          { cardId: CARD_ID, zone: "main", quantity: 3, preferredPrintingId: null },
          { cardId: OTHER_CARD_ID, zone: "overflow", quantity: 2, preferredPrintingId: null },
        ],
      }),
      DECK,
    );

    expect(payload.cards.map((card) => card.zone)).toEqual(["main"]);
    expect(printingsByCardIds).toHaveBeenCalledWith([CARD_ID]);
  });

  it("hands each printing out in the catalogue's own shape", async () => {
    const payload = await buildPublicDeckDetail(
      repos({ cards: [cardRow(CARD_ID)], printings: [printingRow("p-1", CARD_ID)] }),
      DECK,
    );

    expect(catalogPrintingResponseSchema.safeParse(payload.catalog.printings[0]).success).toBe(
      true,
    );
  });

  it("carries the cards behind the printings and the catalogue's sets", async () => {
    const payload = await buildPublicDeckDetail(
      repos({
        cards: [cardRow(CARD_ID, [TOKEN_CARD_ID]), cardRow(TOKEN_CARD_ID)],
        printings: [printingRow("p-1", CARD_ID), printingRow("p-2", TOKEN_CARD_ID)],
      }),
      DECK,
    );

    expect(Object.keys(payload.catalog.cards)).toEqual([CARD_ID, TOKEN_CARD_ID]);
    expect(catalogCardResponseSchema.safeParse(payload.catalog.cards[CARD_ID]).success).toBe(true);
    expect(payload.catalog.sets.map((set) => set.slug)).toEqual(["OGN"]);
  });

  it("marks a card banned only once its ban is in effect", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-17T12:00:00.000Z"));
    const ban = {
      cardId: CARD_ID,
      formatId: WellKnown.banFormat.CONSTRUCTED,
      formatName: "Constructed",
      circuit: null,
      unbannedAt: null,
      reason: null,
    };
    const build = (bannedAt: string) =>
      buildPublicDeckDetail(
        repos({ cards: [cardRow(CARD_ID)], printings: [], bans: [{ ...ban, bannedAt }] }),
        DECK,
      );

    const upcoming = await build("2026-09-18");
    expect(upcoming.cards[0]!.banned).toBe(false);
    const active = await build("2026-09-17");
    expect(active.cards[0]!.banned).toBe(true);
  });

  it("marks no card banned in a format that ignores the banlist", async () => {
    const payload = await buildPublicDeckDetail(
      repos({
        cards: [cardRow(CARD_ID)],
        printings: [],
        bans: [
          {
            cardId: CARD_ID,
            formatId: WellKnown.banFormat.CONSTRUCTED,
            formatName: "Constructed",
            circuit: null,
            bannedAt: "2020-01-01",
            unbannedAt: null,
            reason: null,
          },
        ],
      }),
      { ...DECK, deck: { ...DECK.deck, format: "custom-region" } },
    );
    expect(payload.cards[0]!.banned).toBe(false);
  });
});

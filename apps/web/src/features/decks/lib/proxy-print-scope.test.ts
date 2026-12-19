import { deckCardKey } from "@openrift/shared/deck-cards";
import type { DeckZone } from "@openrift/shared/types/enums";
import { describe, expect, it } from "vitest";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";
import { stubCardOwnership, stubDeckBuilderCard } from "@/test/factories";

import {
  countProxiesByCard,
  proxyCopyCount,
  proxyCoverageByDeckEntry,
  proxyPrintCards,
  rowOwnershipWithProxies,
} from "./proxy-print-scope";

function ownershipFor(entries: [DeckBuilderCard, Partial<CardOwnership>][]) {
  return {
    byDeckEntry: new Map(
      entries.map(([card, overrides]) => [deckCardKey(card), stubCardOwnership(overrides)]),
    ),
  };
}

describe("proxyPrintCards", () => {
  const owned = stubDeckBuilderCard({ cardId: "owned", quantity: 3 });
  const partly = stubDeckBuilderCard({ cardId: "partly", quantity: 3, preferredPrintingId: "p-1" });
  const overflow = stubDeckBuilderCard({
    cardId: "spare",
    quantity: 2,
    zone: "overflow" as DeckZone,
  });
  const cards = [owned, partly, overflow];
  const ownership = ownershipFor([
    [owned, { shortfall: 0 }],
    [partly, { shortfall: 2 }],
    [overflow, { shortfall: 2 }],
  ]);

  it("prints every row for the entire deck", () => {
    expect(proxyPrintCards(cards, "all", ownership)).toBe(cards);
  });

  it("prints only the unowned copies of each row and keeps its printing", () => {
    expect(proxyPrintCards(cards, "missing", ownership)).toEqual([{ ...partly, quantity: 2 }]);
  });

  it("does not count locked copies as missing", () => {
    const locked = ownershipFor([[partly, { shortfall: 2, unowned: 1 }]]);
    expect(proxyPrintCards([partly], "missing", locked)).toEqual([{ ...partly, quantity: 1 }]);
  });

  it("leaves out copies the viewer already has as proxies, across the card's rows", () => {
    const second = stubDeckBuilderCard({
      cardId: "partly",
      quantity: 1,
      zone: "sideboard" as DeckZone,
    });
    const split = ownershipFor([
      [partly, { shortfall: 2 }],
      [second, { shortfall: 1 }],
    ]);
    const proxies = new Map([["partly", 2]]);
    expect(
      proxyCoverageByDeckEntry(
        [partly, second],
        proxies,
        (card) => rowOwnership(split, card)?.unowned ?? 0,
      ),
    ).toEqual(new Map([[deckCardKey(partly), 2]]));
    expect(proxyPrintCards([partly, second], "missing", split, proxies)).toEqual([
      { ...second, quantity: 1 },
    ]);
  });

  it("caps displayed proxies at the unowned quantity and skips overflow", () => {
    const stock = new Map([
      ["partly", 8],
      ["spare", 8],
    ]);
    const split = ownershipFor([
      [partly, { locked: 1, unowned: 1 }],
      [overflow, { unowned: 2 }],
    ]);

    expect(
      proxyCoverageByDeckEntry(cards, stock, (card) => rowOwnership(split, card)?.unowned ?? 0),
    ).toEqual(new Map([[deckCardKey(partly), 1]]));
  });

  it("prints nothing when ownership has not loaded", () => {
    expect(proxyPrintCards(cards, "missing", undefined)).toEqual([]);
  });
});

describe("proxyCopyCount", () => {
  it("sums the copies across rows", () => {
    expect(
      proxyCopyCount([stubDeckBuilderCard({ quantity: 3 }), stubDeckBuilderCard({ quantity: 2 })]),
    ).toBe(5);
  });
});

describe("countProxiesByCard", () => {
  const printingsById = {
    "p-1": { cardId: "c-1" },
    "p-2": { cardId: "c-1" },
    "p-3": { cardId: "c-2" },
  };

  it("counts the viewer's own proxies per card across printings", () => {
    const copies = [
      { printingId: "p-1", groupId: null, isProxy: true },
      { printingId: "p-2", groupId: null, isProxy: true },
      { printingId: "p-3", groupId: null, isProxy: false },
      { printingId: "p-3", groupId: "group-1", isProxy: true },
    ];
    expect(countProxiesByCard(copies, printingsById)).toEqual(new Map([["c-1", 2]]));
  });

  it("skips printings missing from the catalogue", () => {
    expect(
      countProxiesByCard([{ printingId: "gone", groupId: null, isProxy: true }], printingsById),
    ).toEqual(new Map());
  });
});

describe("rowOwnershipWithProxies", () => {
  const main = stubDeckBuilderCard({ cardId: "jinx", quantity: 2 });
  const side = stubDeckBuilderCard({ cardId: "jinx", quantity: 1, zone: "sideboard" as DeckZone });
  const data = ownershipFor([
    [main, { owned: 1, unowned: 1 }],
    [side, { unowned: 1 }],
  ]);
  const coverage = new Map([[deckCardKey(main), 1]]);

  it("adds the proxies covering the row to its entry", () => {
    expect(rowOwnershipWithProxies(data, coverage, main)).toMatchObject({ owned: 1, proxies: 1 });
  });

  it("leaves a row no proxy covers unchanged", () => {
    expect(rowOwnershipWithProxies(data, coverage, side)).toBe(rowOwnership(data, side));
  });

  it("returns nothing while ownership has not loaded", () => {
    expect(rowOwnershipWithProxies(undefined, coverage, main)).toBeUndefined();
  });
});

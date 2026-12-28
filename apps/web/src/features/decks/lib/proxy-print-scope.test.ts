import { deckCardKey } from "@openrift/shared/deck-cards";
import type { DeckZone } from "@openrift/shared/types/enums";
import { describe, expect, it } from "vitest";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";
import { stubCardOwnership, stubDeckBuilderCard } from "@/test/factories";

import {
  countProxiesByCard,
  proxyAvailableForDeck,
  proxyCopyCount,
  proxyCountsByZone,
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

function missingOnly(ownership: ReturnType<typeof ownershipFor>) {
  return (card: DeckBuilderCard) => ({
    missing: rowOwnership(ownership, card)?.unowned ?? 0,
    locked: 0,
  });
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
    expect(proxyCoverageByDeckEntry([partly, second], proxies, missingOnly(split))).toEqual(
      new Map([[deckCardKey(partly), 2]]),
    );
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

    expect(proxyCoverageByDeckEntry(cards, stock, missingOnly(split))).toEqual(
      new Map([[deckCardKey(partly), 1]]),
    );
  });

  it("prints nothing when ownership has not loaded", () => {
    expect(proxyPrintCards(cards, "missing", undefined)).toEqual([]);
  });
});

describe("proxyCoverageByDeckEntry", () => {
  const main = stubDeckBuilderCard({ cardId: "shared", quantity: 2 });
  const side = stubDeckBuilderCard({
    cardId: "shared",
    quantity: 1,
    zone: "sideboard" as DeckZone,
  });
  const gaps = (card: DeckBuilderCard) =>
    card.zone === "sideboard" ? { missing: 1, locked: 0 } : { missing: 0, locked: 2 };

  it("covers a missing copy in a later zone before a locked one in an earlier zone", () => {
    expect(proxyCoverageByDeckEntry([main, side], new Map([["shared", 1]]), gaps)).toEqual(
      new Map([[deckCardKey(side), 1]]),
    );
  });

  it("covers locked copies with the proxies left over", () => {
    expect(proxyCoverageByDeckEntry([main, side], new Map([["shared", 9]]), gaps)).toEqual(
      new Map([
        [deckCardKey(side), 1],
        [deckCardKey(main), 2],
      ]),
    );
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
    expect(countProxiesByCard(copies, printingsById, () => true)).toEqual(new Map([["c-1", 2]]));
  });

  it("counts only the proxies the filter lets through", () => {
    const copies = [
      { printingId: "p-1", groupId: null, isProxy: true, id: "keep" },
      { printingId: "p-2", groupId: null, isProxy: true, id: "skip" },
    ];
    expect(countProxiesByCard(copies, printingsById, (copy) => copy.id === "keep")).toEqual(
      new Map([["c-1", 1]]),
    );
  });

  it("skips printings missing from the catalogue", () => {
    expect(
      countProxiesByCard(
        [{ printingId: "gone", groupId: null, isProxy: true }],
        printingsById,
        () => true,
      ),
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

describe("proxyAvailableForDeck", () => {
  const availability = {
    availabilityById: new Map([
      ["binder", true],
      ["other-box", false],
      ["home", false],
    ]),
    homeCollectionId: "home",
    countExcluded: false,
  };
  const proxy = (collectionId: string, extra: { onLoan?: boolean; reserved?: boolean } = {}) => ({
    collectionId,
    onLoan: false,
    reserved: false,
    ...extra,
  });

  it("counts a proxy in a collection open for deckbuilding or in the deck's own box", () => {
    expect(proxyAvailableForDeck(proxy("binder"), availability)).toBe(true);
    expect(proxyAvailableForDeck(proxy("home"), availability)).toBe(true);
  });

  it("skips a proxy in an excluded collection such as another deck's box", () => {
    expect(proxyAvailableForDeck(proxy("other-box"), availability)).toBe(false);
  });

  it("counts excluded collections when the viewer counts them for real copies", () => {
    expect(
      proxyAvailableForDeck(proxy("other-box"), { ...availability, countExcluded: true }),
    ).toBe(true);
  });

  it("skips a proxy on loan or reserved for a trade", () => {
    expect(proxyAvailableForDeck(proxy("binder", { onLoan: true }), availability)).toBe(false);
    expect(proxyAvailableForDeck(proxy("binder", { reserved: true }), availability)).toBe(false);
  });
});

describe("proxyCountsByZone", () => {
  it("splits covered copies into main deck and sideboard", () => {
    const main = stubDeckBuilderCard({ cardId: "jinx", quantity: 3 });
    const side = stubDeckBuilderCard({ cardId: "vi", zone: "sideboard" as DeckZone });
    const coverage = new Map([
      [deckCardKey(main), 2],
      [deckCardKey(side), 1],
    ]);
    expect(proxyCountsByZone([main, side], coverage)).toEqual({ main: 2, side: 1 });
  });
});

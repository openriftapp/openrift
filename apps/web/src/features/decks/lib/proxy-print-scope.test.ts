import { deckCardKey } from "@openrift/shared/deck-cards";
import type { DeckZone } from "@openrift/shared/types/enums";
import { describe, expect, it } from "vitest";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import { stubCardOwnership, stubDeckBuilderCard } from "@/test/factories";

import { proxyCopyCount, proxyPrintCards } from "./proxy-print-scope";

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

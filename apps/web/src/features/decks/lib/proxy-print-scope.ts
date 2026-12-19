import { deckCardKey } from "@openrift/shared/deck-cards";
import { isCountedZone } from "@openrift/shared/deck-zones";
import type { CopyResponse } from "@openrift/shared/types/api/collection";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership, DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";

export type ProxyPrintScope = "all" | "missing";

/** Allocate personal proxies to missing copies once across the deck's zones. */
export function proxyCoverageByDeckEntry(
  cards: readonly DeckBuilderCard[],
  proxiesByCard: ReadonlyMap<string, number> | undefined,
  missingFor: (card: DeckBuilderCard) => number,
): Map<string, number> {
  const coverage = new Map<string, number>();
  if (!proxiesByCard?.size) {
    return coverage;
  }
  const proxiesLeft = new Map(proxiesByCard);
  for (const card of cards) {
    if (!isCountedZone(card.zone)) {
      continue;
    }
    const available = proxiesLeft.get(card.cardId) ?? 0;
    const covered = Math.min(missingFor(card), available);
    if (covered > 0) {
      coverage.set(deckCardKey(card), covered);
      proxiesLeft.set(card.cardId, available - covered);
    }
  }
  return coverage;
}

export function rowOwnershipWithProxies(
  data: Pick<DeckOwnershipData, "byDeckEntry"> | undefined,
  proxyCoverage: ReadonlyMap<string, number>,
  card: DeckBuilderCard,
): CardOwnership | undefined {
  const entry = rowOwnership(data, card);
  const proxies = proxyCoverage.get(deckCardKey(card));
  return entry && proxies ? { ...entry, proxies } : entry;
}

/**
 * The rows a proxy sheet prints. Missing rows keep their printing and print the unowned copies,
 * less the proxies the viewer already has of that card.
 */
export function proxyPrintCards(
  cards: DeckBuilderCard[],
  scope: ProxyPrintScope,
  ownership: Pick<DeckOwnershipData, "byDeckEntry"> | undefined,
  proxiesByCard: ReadonlyMap<string, number> = new Map(),
): DeckBuilderCard[] {
  if (scope === "all") {
    return cards;
  }
  const missingFor = (card: DeckBuilderCard) => rowOwnership(ownership, card)?.unowned ?? 0;
  const coverage = proxyCoverageByDeckEntry(cards, proxiesByCard, missingFor);
  return cards.flatMap((card) => {
    if (!isCountedZone(card.zone)) {
      return [];
    }
    const quantity = missingFor(card) - (coverage.get(deckCardKey(card)) ?? 0);
    return quantity > 0 ? [{ ...card, quantity }] : [];
  });
}

/** Personal proxy copies only: a group collection's proxies are not the viewer's. */
export function countProxiesByCard(
  copies: readonly Pick<CopyResponse, "printingId" | "groupId" | "isProxy">[],
  printingsById: Readonly<Record<string, { cardId: string } | undefined>>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const copy of copies) {
    const cardId = printingsById[copy.printingId]?.cardId;
    if (copy.isProxy && copy.groupId === null && cardId !== undefined) {
      counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }
  }
  return counts;
}

export function proxyCopyCount(cards: DeckBuilderCard[]): number {
  return cards.reduce((sum, card) => sum + card.quantity, 0);
}

import { deckCardKey } from "@openrift/shared/deck-cards";
import { REQUIRED_ZONES, isCountedZone } from "@openrift/shared/deck-zones";
import type { CopyResponse } from "@openrift/shared/types/api/collection";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership, DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";

export type ProxyPrintScope = "all" | "missing";

/** Each proxy covers one copy across the deck's zones: missing copies first, then locked ones. */
export function proxyCoverageByDeckEntry(
  cards: readonly DeckBuilderCard[],
  proxiesByCard: ReadonlyMap<string, number> | undefined,
  gapsFor: (card: DeckBuilderCard) => { missing: number; locked: number },
): Map<string, number> {
  const coverage = new Map<string, number>();
  if (!proxiesByCard?.size) {
    return coverage;
  }
  const proxiesLeft = new Map(proxiesByCard);
  for (const gap of ["missing", "locked"] as const) {
    for (const card of cards) {
      if (!isCountedZone(card.zone)) {
        continue;
      }
      const available = proxiesLeft.get(card.cardId) ?? 0;
      const covered = Math.min(gapsFor(card)[gap], available);
      if (covered > 0) {
        const key = deckCardKey(card);
        coverage.set(key, (coverage.get(key) ?? 0) + covered);
        proxiesLeft.set(card.cardId, available - covered);
      }
    }
  }
  return coverage;
}

export function proxyCountsByZone(
  cards: readonly DeckBuilderCard[],
  proxyCoverage: ReadonlyMap<string, number>,
): { main: number; side: number } {
  const counts = { main: 0, side: 0 };
  for (const card of cards) {
    const covered = proxyCoverage.get(deckCardKey(card)) ?? 0;
    if (REQUIRED_ZONES.includes(card.zone)) {
      counts.main += covered;
    } else {
      counts.side += covered;
    }
  }
  return counts;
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
  const coverage = proxyCoverageByDeckEntry(cards, proxiesByCard, (card) => ({
    missing: missingFor(card),
    locked: 0,
  }));
  return cards.flatMap((card) => {
    if (!isCountedZone(card.zone)) {
      return [];
    }
    const quantity = missingFor(card) - (coverage.get(deckCardKey(card)) ?? 0);
    return quantity > 0 ? [{ ...card, quantity }] : [];
  });
}

export interface ProxyAvailability {
  availabilityById: ReadonlyMap<string, boolean>;
  homeCollectionId: string | null;
  countExcluded: boolean;
}

/** The rules that make a real copy available for deckbuilding, applied to a proxy. */
export function proxyAvailableForDeck(
  copy: Pick<CopyResponse, "collectionId" | "onLoan" | "reserved">,
  availability: ProxyAvailability,
): boolean {
  if (copy.onLoan || copy.reserved) {
    return false;
  }
  return (
    availability.countExcluded ||
    copy.collectionId === availability.homeCollectionId ||
    (availability.availabilityById.get(copy.collectionId) ?? true)
  );
}

/** Personal proxy copies only: a group collection's proxies are not the viewer's. */
export function countProxiesByCard<
  Copy extends Pick<CopyResponse, "printingId" | "groupId" | "isProxy">,
>(
  copies: readonly Copy[],
  printingsById: Readonly<Record<string, { cardId: string } | undefined>>,
  isAvailable: (copy: Copy) => boolean,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const copy of copies) {
    const cardId = printingsById[copy.printingId]?.cardId;
    if (copy.isProxy && copy.groupId === null && cardId !== undefined && isAvailable(copy)) {
      counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }
  }
  return counts;
}

export function proxyCopyCount(cards: DeckBuilderCard[]): number {
  return cards.reduce((sum, card) => sum + card.quantity, 0);
}

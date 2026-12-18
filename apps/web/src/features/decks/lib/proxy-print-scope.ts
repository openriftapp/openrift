import { isCountedZone } from "@openrift/shared/deck-zones";
import type { CopyResponse } from "@openrift/shared/types/api/collection";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";

export type ProxyPrintScope = "all" | "missing";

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
  const proxiesLeft = new Map(proxiesByCard);
  return cards.flatMap((card) => {
    if (!isCountedZone(card.zone)) {
      return [];
    }
    const unowned = rowOwnership(ownership, card)?.unowned ?? 0;
    const covered = Math.min(unowned, proxiesLeft.get(card.cardId) ?? 0);
    proxiesLeft.set(card.cardId, (proxiesLeft.get(card.cardId) ?? 0) - covered);
    const quantity = unowned - covered;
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

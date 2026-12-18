import { isCountedZone } from "@openrift/shared/deck-zones";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";

export type ProxyPrintScope = "all" | "missing";

/** The rows a proxy sheet prints; missing rows keep their printing with only the unowned copies. */
export function proxyPrintCards(
  cards: DeckBuilderCard[],
  scope: ProxyPrintScope,
  ownership: Pick<DeckOwnershipData, "byDeckEntry"> | undefined,
): DeckBuilderCard[] {
  if (scope === "all") {
    return cards;
  }
  return cards.flatMap((card) => {
    const quantity = rowOwnership(ownership, card)?.unowned ?? 0;
    return isCountedZone(card.zone) && quantity > 0 ? [{ ...card, quantity }] : [];
  });
}

export function proxyCopyCount(cards: DeckBuilderCard[]): number {
  return cards.reduce((sum, card) => sum + card.quantity, 0);
}

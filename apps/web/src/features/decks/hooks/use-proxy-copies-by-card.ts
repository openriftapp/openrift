import { eq, useLiveQuery } from "@tanstack/react-db";

import { useCardsOnDemand } from "@/features/cards/hooks/use-cards";
import { useCollectionsList } from "@/features/collections/hooks/use-collections";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";
import {
  countProxiesByCard,
  proxyAvailableForDeck,
  proxyCoverageByDeckEntry,
} from "@/features/decks/lib/proxy-print-scope";
import { useDisplayStore } from "@/stores/display-store";

/**
 * The viewer's own proxy copies per card that a deck can use, by the rules that make a real copy
 * available for deckbuilding; undefined while disabled or loading.
 */
export function useProxyCopiesByCard(
  enabled: boolean,
  homeCollectionId?: string | null,
): ReadonlyMap<string, number> | undefined {
  const copiesCollection = useCopiesCollection();
  const collections = useCollectionsList();
  const countExcluded = useDisplayStore((state) => state.countExcludedCollections);
  const catalog = useCardsOnDemand(enabled);
  const { data: proxies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection
        ? q.from({ copy: copiesCollection }).where(({ copy }) => eq(copy.isProxy, true))
        : null,
  });

  if (!enabled || !proxies || !catalog || !collections) {
    return undefined;
  }
  const availability = {
    availabilityById: new Map(collections.map((col) => [col.id, col.availableForDeckbuilding])),
    homeCollectionId: homeCollectionId ?? null,
    countExcluded,
  };
  return countProxiesByCard(proxies, catalog.printingsById, (copy) =>
    proxyAvailableForDeck(copy, availability),
  );
}

/** How many of each deck row's missing or locked copies the viewer's proxies cover. */
export function useDeckProxyCoverage(
  cards: readonly DeckBuilderCard[],
  ownershipData: DeckOwnershipData | undefined,
  options: { enabled: boolean; homeCollectionId?: string | null },
): { proxiesByCard: ReadonlyMap<string, number> | undefined; coverage: Map<string, number> } {
  const proxiesByCard = useProxyCopiesByCard(options.enabled, options.homeCollectionId);
  const coverage = proxyCoverageByDeckEntry(cards, proxiesByCard, (card) => {
    const entry = rowOwnership(ownershipData, card);
    return { missing: entry?.unowned ?? 0, locked: entry?.locked ?? 0 };
  });
  return { proxiesByCard, coverage };
}

import { eq, useLiveQuery } from "@tanstack/react-db";

import { useCardsOnDemand } from "@/features/cards/hooks/use-cards";
import { useCollectionsList } from "@/features/collections/hooks/use-collections";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import { countProxiesByCard, proxyAvailableForDeck } from "@/features/decks/lib/proxy-print-scope";
import { useDisplayStore } from "@/stores/display-store";

/**
 * The viewer's own proxy copies per card; undefined while disabled or loading. With a deck's
 * home collection, only proxies a real copy in the same place would count for are counted.
 */
export function useProxyCopiesByCard(
  enabled: boolean,
  deck?: { homeCollectionId: string | null },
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

  if (!enabled || !proxies || !catalog || (deck && !collections)) {
    return undefined;
  }
  if (!deck || !collections) {
    return countProxiesByCard(proxies, catalog.printingsById);
  }
  const availability = {
    availabilityById: new Map(collections.map((col) => [col.id, col.availableForDeckbuilding])),
    homeCollectionId: deck.homeCollectionId,
    countExcluded,
  };
  return countProxiesByCard(proxies, catalog.printingsById, (copy) =>
    proxyAvailableForDeck(copy, availability),
  );
}

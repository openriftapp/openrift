import { eq, useLiveQuery } from "@tanstack/react-db";

import { useCardsOnDemand } from "@/features/cards/hooks/use-cards";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import { countProxiesByCard } from "@/features/decks/lib/proxy-print-scope";

/** The viewer's own proxy copies per card; undefined while disabled or loading. */
export function useProxyCopiesByCard(enabled: boolean): ReadonlyMap<string, number> | undefined {
  const copiesCollection = useCopiesCollection();
  const catalog = useCardsOnDemand(enabled);
  const { data: proxies } = useLiveQuery({
    query: (q) =>
      enabled && copiesCollection
        ? q.from({ copy: copiesCollection }).where(({ copy }) => eq(copy.isProxy, true))
        : null,
  });

  if (!enabled || !proxies || !catalog) {
    return undefined;
  }
  return countProxiesByCard(proxies, catalog.printingsById);
}

import { useQuery } from "@tanstack/react-query";

import {
  storeCardListsQueryOptions,
  storesOnListsQueryOptions,
} from "@/features/stores/lib/store-card-lists-queries";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUserId } from "@/hooks/use-session";

/** Only in the browser: the page around it may be cached for everyone. */
export function useStoreCardLists(slug: string) {
  const hydrated = useHydrated();
  const userId = useUserId();
  return useQuery({
    ...storeCardListsQueryOptions(slug, userId),
    enabled: hydrated,
  });
}

export function useStoresOnLists(enabled: boolean) {
  const hydrated = useHydrated();
  const userId = useUserId();
  return useQuery({
    ...storesOnListsQueryOptions(userId),
    enabled: enabled && hydrated && userId !== null,
  });
}

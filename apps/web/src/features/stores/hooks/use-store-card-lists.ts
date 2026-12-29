import { useQuery } from "@tanstack/react-query";

import { storeCardListsQueryOptions } from "@/features/stores/lib/store-card-lists-queries";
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

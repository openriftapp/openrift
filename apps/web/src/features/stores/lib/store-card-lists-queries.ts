import { publicStoreCardsContract } from "@openrift/shared/contracts/store-cards";
import { MINUTE_MS } from "@openrift/shared/format-date";
import type { StoreCardListsResponse } from "@openrift/shared/types/api/store-cards";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { STORE_CARD_LISTS_KEY } from "@/features/stores/lib/store-queries";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchStoreCardLists = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreCardListsResponse> =>
    apiOrpcClient(publicStoreCardsContract, context.cookie).lists({ slug }),
  );

export function storeCardListsQueryOptions(slug: string, userId: string | null) {
  return queryOptions({
    queryKey: [...STORE_CARD_LISTS_KEY, slug, userId] as const,
    queryFn: () => fetchStoreCardLists({ data: slug }),
    staleTime: MINUTE_MS,
  });
}

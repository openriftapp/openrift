import { storeCardsContract } from "@openrift/shared/contracts/store-cards";
import type { StoreCardsResponse } from "@openrift/shared/types/api/store-cards";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchStoreCards = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreCardsResponse> =>
    orNotFound(apiOrpcClient(storeCardsContract, context.cookie).get({ slug })),
  );

export function storeCardsQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: ["store-cards", userId, slug] as const,
    queryFn: () => fetchStoreCards({ data: slug }),
  });
}

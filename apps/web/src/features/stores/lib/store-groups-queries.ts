import { storeGroupsContract } from "@openrift/shared/contracts/store-groups";
import type { StoreGroupsResponse } from "@openrift/shared/types/api/store-groups";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchStoreGroups = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreGroupsResponse> =>
    orNotFound(apiOrpcClient(storeGroupsContract, context.cookie).list({ slug })),
  );

export function storeGroupsQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: ["store-groups", userId, slug] as const,
    queryFn: () => fetchStoreGroups({ data: slug }),
  });
}

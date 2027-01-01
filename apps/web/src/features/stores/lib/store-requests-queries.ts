import { storeRequestsContract } from "@openrift/shared/contracts/store-requests";
import type { StoreRequestListResponse } from "@openrift/shared/contracts/store-requests";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchRequests = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreRequestListResponse> =>
    orNotFound(apiOrpcClient(storeRequestsContract, context.cookie).list({ slug })),
  );

export const storeRequestsKey = (userId: string, slug: string) =>
  ["store-requests", userId, slug] as const;

export function storeRequestsQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: storeRequestsKey(userId, slug),
    queryFn: () => fetchRequests({ data: slug }),
  });
}

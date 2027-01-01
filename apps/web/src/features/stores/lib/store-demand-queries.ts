import { storeDemandContract } from "@openrift/shared/contracts/store-demand";
import type {
  StoreDemandOfferersResponse,
  StoreDemandResponse,
} from "@openrift/shared/types/api/store-demand";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { API_LONG_WRITE_TIMEOUT_MS } from "@/lib/server-fns/api-deadline";
import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

/** Lists filled by rules are worked out for every member, which can take a while. */
const clientFor = (cookie: string) =>
  apiOrpcClient(storeDemandContract, cookie, { timeoutMs: API_LONG_WRITE_TIMEOUT_MS });

const fetchDemand = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreDemandResponse> =>
    orNotFound(clientFor(context.cookie).get({ slug })),
  );

const fetchOfferers = createServerFn({ method: "GET" })
  .validator((input: { slug: string; cardId: string }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<StoreDemandOfferersResponse> =>
    clientFor(context.cookie).offerers(data),
  );

export function storeDemandQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: ["store-demand", userId, slug] as const,
    queryFn: () => fetchDemand({ data: slug }),
  });
}

export function storeOfferersQueryOptions(userId: string, slug: string, cardId: string) {
  return queryOptions({
    queryKey: ["store-demand", userId, slug, "offerers", cardId] as const,
    queryFn: () => fetchOfferers({ data: { slug, cardId } }),
  });
}

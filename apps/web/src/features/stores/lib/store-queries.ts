import { storesContract } from "@openrift/shared/contracts/stores";
import { MINUTE_MS } from "@openrift/shared/format-date";
import { STORE_PAST_EVENTS_PAGE_SIZE } from "@openrift/shared/store-page-size";
import type {
  StoreDetailResponse,
  StorePastEventsResponse,
} from "@openrift/shared/types/api/store";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

/** Every store's card lists, for all viewers. */
export const STORE_CARD_LISTS_KEY = ["store-card-lists"] as const;

export const STORES_ON_LISTS_KEY = [...STORE_CARD_LISTS_KEY, { scope: "own-lists" }] as const;

export const storeKeys = {
  all: ["stores"] as const,
  store: (slug: string) => ["stores", slug] as const,
  pastEvents: (slug: string) => ["stores", slug, "past-events"] as const,
};

const fetchStore = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .handler(({ data: slug }): Promise<StoreDetailResponse> =>
    orNotFound(apiOrpcClient(storesContract).store({ slug })),
  );

export function storeQueryOptions(slug: string) {
  return queryOptions({
    queryKey: storeKeys.store(slug),
    queryFn: () => fetchStore({ data: slug }),
    staleTime: 5 * MINUTE_MS,
  });
}

const fetchPastEvents = createServerFn({ method: "GET" })
  .validator((input: { slug: string; page: number }) => input)
  .handler(({ data }): Promise<StorePastEventsResponse> =>
    orNotFound(apiOrpcClient(storesContract).pastEvents(data)),
  );

/** The first page arrives with the store itself. */
export function storePastEventsQueryOptions(slug: string, firstPage: StorePastEventsResponse) {
  return infiniteQueryOptions({
    queryKey: storeKeys.pastEvents(slug),
    queryFn: ({ pageParam }) => fetchPastEvents({ data: { slug, page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last: StorePastEventsResponse, _pages, page: number) =>
      page * STORE_PAST_EVENTS_PAGE_SIZE < last.total ? page + 1 : undefined,
    initialData: { pages: [firstPage], pageParams: [1] },
    staleTime: 5 * MINUTE_MS,
  });
}

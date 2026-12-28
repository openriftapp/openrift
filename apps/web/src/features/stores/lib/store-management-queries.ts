import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import {
  storeClaimConfirmationContract,
  storeManagementContract,
} from "@openrift/shared/contracts/store-management";
import { storesContract } from "@openrift/shared/contracts/stores";
import { MINUTE_MS } from "@openrift/shared/format-date";
import type { StoreSearchResponse } from "@openrift/shared/types/api/store";
import type {
  AdminStoreClaimsResponse,
  GroupStorePagesResponse,
  MyStoresResponse,
  StoreClaimConfirmation,
  StoreEditResponse,
} from "@openrift/shared/types/api/store-management";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

export interface Position {
  latitude: number;
  longitude: number;
}

export const storeManagementKeys = {
  mine: (userId: string) => ["my-stores", userId] as const,
  edit: (userId: string, slug: string) => ["my-stores", userId, slug] as const,
  groupPages: (userId: string, slug: string) => ["group-store-pages", userId, slug] as const,
  search: (term: string) => ["store-search", term] as const,
  adminClaims: ["admin", "store-claims"] as const,
};

const fetchMyStores = createServerFn({ method: "GET" })
  .middleware([withCookies])
  .handler(({ context }): Promise<MyStoresResponse> =>
    apiOrpcClient(storeManagementContract, context.cookie).mine(),
  );

export function myStoresQueryOptions(userId: string) {
  return queryOptions({
    queryKey: storeManagementKeys.mine(userId),
    queryFn: () => fetchMyStores(),
  });
}

const fetchStoreEdit = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<StoreEditResponse> =>
    orNotFound(apiOrpcClient(storeManagementContract, context.cookie).edit({ slug })),
  );

export function storeEditQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: storeManagementKeys.edit(userId, slug),
    queryFn: () => fetchStoreEdit({ data: slug }),
  });
}

const fetchGroupPages = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<GroupStorePagesResponse> =>
    apiOrpcClient(storeManagementContract, context.cookie).groupPages({ slug }),
  );

export function groupStorePagesQueryOptions(userId: string, slug: string) {
  return queryOptions({
    queryKey: storeManagementKeys.groupPages(userId, slug),
    queryFn: () => fetchGroupPages({ data: slug }),
  });
}

const searchStoresFn = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .handler(({ data: q }): Promise<StoreSearchResponse> =>
    apiOrpcClient(storesContract).search({ q }),
  );

export function storeSearchQueryOptions(term: string) {
  return queryOptions({
    queryKey: storeManagementKeys.search(term),
    queryFn: () => searchStoresFn({ data: term }),
    staleTime: 5 * MINUTE_MS,
  });
}

const fetchNearbyStores = createServerFn({ method: "POST" })
  .validator((input: Position) => input)
  .handler(({ data }): Promise<StoreSearchResponse> => apiOrpcClient(storesContract).nearby(data));

export function nearbyStoresQueryOptions(position: Position) {
  return queryOptions({
    queryKey: ["store-search", "nearby", position.latitude, position.longitude] as const,
    queryFn: () => fetchNearbyStores({ data: position }),
    staleTime: 5 * MINUTE_MS,
  });
}

const fetchClaimConfirmation = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .handler(({ data: token }): Promise<StoreClaimConfirmation> =>
    orNotFound(apiOrpcClient(storeClaimConfirmationContract).show({ token })),
  );

export function claimConfirmationQueryOptions(token: string) {
  return queryOptions({
    queryKey: ["store-claim-confirmation", token] as const,
    queryFn: () => fetchClaimConfirmation({ data: token }),
  });
}

const fetchAdminClaims = createServerFn({ method: "GET" })
  .middleware([withCookies])
  .handler(({ context }): Promise<AdminStoreClaimsResponse> =>
    apiOrpcClient(adminStoresContract, context.cookie).claims(),
  );

export const adminStoreClaimsQueryOptions = queryOptions({
  queryKey: storeManagementKeys.adminClaims,
  queryFn: () => fetchAdminClaims(),
});

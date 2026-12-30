import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import type {
  AdminStoreFacts,
  AdminStoreFilter,
  StoreSource,
} from "@openrift/shared/types/api/admin-store";
import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  adminStoreDetailQueryOptions,
  adminStoreDuplicatesQueryOptions,
  adminStoresKeys,
  adminStoresQueryOptions,
} from "@/features/admin/lib/admin-stores-queries";
import { storeManagementKeys } from "@/features/stores/lib/store-management-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

interface Visibility {
  slug: string;
  isHidden?: boolean;
  isAddressHidden?: boolean;
}

const visibilityFn = createServerFn({ method: "POST" })
  .validator((input: Visibility) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).updateVisibility(data);
  });

const createFn = createServerFn({ method: "POST" })
  .validator((input: AdminStoreFacts) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ slug: string }> =>
    apiOrpcClient(adminStoresContract, context.cookie).create(data),
  );

const updateFactsFn = createServerFn({ method: "POST" })
  .validator((input: AdminStoreFacts & { slug: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).updateFacts(data);
  });

const mergeFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; intoSlug: string }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ slug: string }> =>
    apiOrpcClient(adminStoresContract, context.cookie).merge(data),
  );

const splitFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; source: StoreSource; sourceId: string }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ slug: string }> =>
    apiOrpcClient(adminStoresContract, context.cookie).split(data),
  );

const markDifferentFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; otherSlug: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).markDifferent(data);
  });

const setProPaidUntilFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; paidUntil: string | null }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).setProPaidUntil(data);
  });

/** A merge also moves open claims. */
const STORE_VIEWS = [adminStoresKeys.all, storeManagementKeys.adminClaims];

export function useAdminStores(q: string, filter: AdminStoreFilter) {
  return useQuery({
    ...adminStoresQueryOptions(q, filter),
    enabled: q !== "" || filter !== "all",
    placeholderData: keepPreviousData,
  });
}

export function useAdminStoreDuplicates() {
  return useQuery(adminStoreDuplicatesQueryOptions);
}

export function useAdminStore(slug: string) {
  return useSuspenseQuery(adminStoreDetailQueryOptions(slug));
}

export function useUpdateStoreVisibility() {
  return useMutationWithInvalidation({
    mutationFn: (data: Visibility) => visibilityFn({ data }),
    invalidates: STORE_VIEWS,
  });
}

export function useSetStoreProPaidUntil() {
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; paidUntil: string | null }) => setProPaidUntilFn({ data }),
    invalidates: STORE_VIEWS,
  });
}

export function useCreateStore() {
  return useMutationWithInvalidation({
    mutationFn: (data: AdminStoreFacts) => createFn({ data }),
    meta: { inlineError: true },
    invalidates: STORE_VIEWS,
  });
}

export function useUpdateStoreFacts() {
  return useMutationWithInvalidation({
    mutationFn: (data: AdminStoreFacts & { slug: string }) => updateFactsFn({ data }),
    meta: { inlineError: true },
    invalidates: STORE_VIEWS,
  });
}

export function useMergeStores() {
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; intoSlug: string }) => mergeFn({ data }),
    invalidates: STORE_VIEWS,
  });
}

export function useSplitStore() {
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; source: StoreSource; sourceId: string }) =>
      splitFn({ data }),
    invalidates: STORE_VIEWS,
  });
}

export function useMarkStoresDifferent() {
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; otherSlug: string }) => markDifferentFn({ data }),
    invalidates: [adminStoresKeys.duplicates],
  });
}

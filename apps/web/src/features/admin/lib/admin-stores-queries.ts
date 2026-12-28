import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import type {
  AdminStoreDetailResponse,
  AdminStoreDuplicatesResponse,
  AdminStoreFilter,
  AdminStoreListResponse,
} from "@openrift/shared/types/api/admin-store";
import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { orNotFound } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

export const adminStoresKeys = {
  all: ["admin", "stores"] as const,
  list: (q: string, filter: AdminStoreFilter) => ["admin", "stores", "list", filter, q] as const,
  duplicates: ["admin", "stores", "duplicates"] as const,
  detail: (slug: string) => ["admin", "stores", "detail", slug] as const,
};

const fetchStores = createServerFn({ method: "GET" })
  .validator((input: { q: string; filter: AdminStoreFilter }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<AdminStoreListResponse> =>
    apiOrpcClient(adminStoresContract, context.cookie).list(data),
  );

export function adminStoresQueryOptions(q: string, filter: AdminStoreFilter) {
  return queryOptions({
    queryKey: adminStoresKeys.list(q, filter),
    queryFn: () => fetchStores({ data: { q, filter } }),
  });
}

const fetchDuplicates = createServerFn({ method: "GET" })
  .middleware([withCookies])
  .handler(({ context }): Promise<AdminStoreDuplicatesResponse> =>
    apiOrpcClient(adminStoresContract, context.cookie).duplicates(),
  );

export const adminStoreDuplicatesQueryOptions = queryOptions({
  queryKey: adminStoresKeys.duplicates,
  queryFn: () => fetchDuplicates(),
});

const fetchStoreDetail = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<AdminStoreDetailResponse> =>
    orNotFound(apiOrpcClient(adminStoresContract, context.cookie).detail({ slug })),
  );

export function adminStoreDetailQueryOptions(slug: string) {
  return queryOptions({
    queryKey: adminStoresKeys.detail(slug),
    queryFn: () => fetchStoreDetail({ data: slug }),
  });
}

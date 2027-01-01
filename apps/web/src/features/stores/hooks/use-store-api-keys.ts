import { storeApiKeysContract } from "@openrift/shared/contracts/store-list-api";
import type { StoreApiKey } from "@openrift/shared/types/api/store-cards";
import { useQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchStoreApiKeys = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ items: StoreApiKey[] }> =>
    apiOrpcClient(storeApiKeysContract, context.cookie).list({ slug: data }),
  );

const createStoreApiKeyFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; name: string }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ key: StoreApiKey; token: string }> =>
    apiOrpcClient(storeApiKeysContract, context.cookie).create(data),
  );

const revokeStoreApiKeyFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; keyId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeApiKeysContract, context.cookie).revoke(data);
  });

const storeApiKeysKey = (userId: string, slug: string) => ["store-api-keys", userId, slug] as const;

export function useStoreApiKeys(slug: string) {
  const userId = useRequiredUserId();
  return useQuery({
    queryKey: storeApiKeysKey(userId, slug),
    queryFn: () => fetchStoreApiKeys({ data: slug }),
    select: (response) => response.items,
  });
}

export function useCreateStoreApiKey(slug: string) {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (name: string) => createStoreApiKeyFn({ data: { slug, name } }),
    meta: { inlineError: true },
    invalidates: () => [storeApiKeysKey(userId, slug)],
  });
}

export function useRevokeStoreApiKey(slug: string) {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (keyId: string) => revokeStoreApiKeyFn({ data: { slug, keyId } }),
    invalidates: () => [storeApiKeysKey(userId, slug)],
  });
}

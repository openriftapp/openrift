import { storeDemandContract } from "@openrift/shared/contracts/store-demand";
import type { StoreUsageAction } from "@openrift/shared/types/api/store-demand";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import {
  storeDemandQueryOptions,
  storeOfferersQueryOptions,
} from "@/features/stores/lib/store-demand-queries";
import { useRequiredUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const recordUsageFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; action: StoreUsageAction }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeDemandContract, context.cookie).recordUsage(data);
  });

export function useStoreDemand(slug: string) {
  return useQuery(storeDemandQueryOptions(useRequiredUserId(), slug));
}

export function useStoreOfferers(slug: string, cardId: string) {
  return useQuery(storeOfferersQueryOptions(useRequiredUserId(), slug, cardId));
}

/** A count that gets lost is not worth a message to the store. */
export function useRecordStoreUsage(slug: string): (action: StoreUsageAction) => void {
  const { mutate } = useMutation({
    mutationFn: (action: StoreUsageAction) => recordUsageFn({ data: { slug, action } }),
    meta: { inlineError: true },
  });
  return (action) => mutate(action);
}

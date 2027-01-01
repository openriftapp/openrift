import { cardTradesContract } from "@openrift/shared/contracts/card-trades";
import type {
  CardTradeCopyOptionsResponse,
  CardTradeLiveAnnotation,
  CardTradeResponse,
  CardTradeRole,
} from "@openrift/shared/types/api/card-trade";
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { copiesKeys } from "@/features/collections/lib/collections-query-keys";
import {
  fetchUserTrades,
  liveTradesByPrintingQueryOptions,
  tradeSheetQueryOptions,
  userTradesQueryOptions,
} from "@/features/groups/lib/card-trades-queries";
import { badgesKeys, friendGroupsKeys, tradesKeys } from "@/features/groups/lib/groups-query-keys";
import { runTradeSettlement } from "@/features/groups/lib/trade-settlement-request";
import { listsKeys } from "@/features/lists/lib/lists-query-keys";
import { STORE_CARD_LISTS_KEY } from "@/features/stores/lib/store-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId, useUserId } from "@/hooks/use-session";
import { reportMutationError } from "@/lib/query-client";
import { errorStatus } from "@/lib/server-fns/api-error";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const fetchTradeCopyOptions = createServerFn({ method: "GET" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: tradeId }): Promise<CardTradeCopyOptionsResponse> =>
    apiOrpcClient(cardTradesContract, context.cookie).copyOptions({ id: tradeId }),
  );

const createTradeFn = createServerFn({ method: "POST" })
  .validator(
    (input: {
      groupSlug: string;
      counterpartyUserId: string;
      role: CardTradeRole;
      printingId: string;
      cardId?: string;
      quantity: number;
      copyIds?: string[];
    }) => input,
  )
  .middleware([withCookies])
  .handler(({ context, data }) => apiOrpcClient(cardTradesContract, context.cookie).create(data));

const markAgreedSeenFn = createServerFn({ method: "POST" })
  .validator((input: { counterpartyUserId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(cardTradesContract, context.cookie).markAgreedSeen(data);
  });

const setTradeQuantityFn = createServerFn({ method: "POST" })
  .validator((input: { tradeId: string; quantity: number }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<CardTradeResponse> =>
    apiOrpcClient(cardTradesContract, context.cookie).setQuantity({
      id: data.tradeId,
      quantity: data.quantity,
    }),
  );

const tradeActionFn = createServerFn({ method: "POST" })
  .validator((input: { tradeId: string; action: "decline" | "cancel" }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<CardTradeResponse> =>
    // decline/cancel share one { id } -> CardTradeResponse shape; accept is separate
    // because it also carries the giver's copy choice.
    apiOrpcClient(cardTradesContract, context.cookie)[data.action]({ id: data.tradeId }),
  );

const acceptTradeFn = createServerFn({ method: "POST" })
  .validator((input: { tradeId: string; copyIds?: string[] }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<CardTradeResponse> =>
    apiOrpcClient(cardTradesContract, context.cookie).accept({
      id: data.tradeId,
      copyIds: data.copyIds,
    }),
  );

const applyTradeSyncFn = createServerFn({ method: "POST" })
  .validator(
    (input: {
      requestId: string;
      tradeId: string;
      targetCollectionId?: string;
      copyIds?: string[];
      quantity?: number;
    }) => input,
  )
  .middleware([withCookies])
  .handler(({ context, data }) =>
    apiOrpcClient(cardTradesContract, context.cookie).sync({
      requestId: data.requestId,
      id: data.tradeId,
      targetCollectionId: data.targetCollectionId,
      copyIds: data.copyIds,
      quantity: data.quantity,
    }),
  );

const skipTradeSyncFn = createServerFn({ method: "POST" })
  .validator((input: { tradeId: string; quantity?: number; requestId: string }) => input)
  .middleware([withCookies])
  .handler(({ context, data }) =>
    apiOrpcClient(cardTradesContract, context.cookie).skipSync({
      requestId: data.requestId,
      id: data.tradeId,
      quantity: data.quantity,
    }),
  );

export function useGroupTrades(groupId: string) {
  const userId = useRequiredUserId();
  return useQuery(
    queryOptions({
      queryKey: tradesKeys.byGroup(userId, groupId),
      queryFn: () => fetchUserTrades({ data: { groupId } }),
      staleTime: 0,
    }),
  );
}

/** A plain (non-suspense) query so it can live in the header without an authenticated route boundary. */
export function useUserTrades() {
  const userId = useUserId();
  return useQuery({
    ...userTradesQueryOptions(userId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

/**
 * Deliberately not polled: `refetchInterval` is per-observer, and a card-browser
 * cell mounts this hook once per visible card, so a poll would arm one timer per cell.
 */
export function useLiveTradesByPrinting() {
  const userId = useUserId();
  return useQuery(liveTradesByPrintingQueryOptions(userId));
}

/**
 * Only the `reserved` phase counts: it is the only phase that pins a copy, so it's
 * the only one that can't promise stock that never arrives.
 */
export function aggregateIncomingTradeCounts(
  annotations: readonly CardTradeLiveAnnotation[],
): Record<string, number> {
  const incoming: Record<string, number> = {};
  for (const annotation of annotations) {
    if (annotation.role !== "receiver" || annotation.phase !== "reserved") {
      continue;
    }
    incoming[annotation.printingId] = (incoming[annotation.printingId] ?? 0) + annotation.quantity;
  }
  return incoming;
}

/** The underlying query drops a settled side immediately, so there is no window where a card counts as both incoming and a real copy. */
export function useIncomingTradeCounts(enabled: boolean): {
  data: Record<string, number> | undefined;
} {
  const userId = useUserId();
  const { data } = useQuery({
    ...liveTradesByPrintingQueryOptions(userId),
    enabled,
  });
  if (!enabled || data === undefined) {
    return { data: undefined };
  }
  return { data: aggregateIncomingTradeCounts(data.annotations) };
}

/**
 * Deliberately not polled: the live trades this page also renders come from
 * {@link useUserTrades}, and every trade mutation invalidates this key via the shared `trades` prefix.
 */
export function useTradeSheet(memberId: string) {
  const userId = useRequiredUserId();
  return useSuspenseQuery(tradeSheetQueryOptions(userId, memberId));
}

/**
 * Must be pulled via `query()` at Accept time, not a mounted `useQuery`, so
 * a reopened picker never sees a stale, already-claimed copy list.
 */
export function tradeCopyOptionsQueryOptions(userId: string, tradeId: string) {
  return queryOptions({
    queryKey: tradesKeys.copyOptions(userId, tradeId),
    queryFn: () => fetchTradeCopyOptions({ data: tradeId }),
    staleTime: 0,
  });
}

function tradeInvalidationKeys(userId: string, groupSlug?: string): (readonly unknown[])[] {
  const keys: (readonly unknown[])[] = [
    tradesKeys.all(userId),
    badgesKeys.all(userId),
    copiesKeys.all(userId),
    listsKeys.all(userId),
    STORE_CARD_LISTS_KEY,
  ];
  if (groupSlug !== undefined) {
    keys.push(friendGroupsKeys.matches(userId, groupSlug));
  }
  return keys;
}

/** The trades list is left alone on purpose: the "new" markers stay up for the visit that clears them. */
export function useMarkAgreedTradesSeen() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { counterpartyUserId: string }>({
    mutationFn: (data) => markAgreedSeenFn({ data }),
    invalidates: () => [badgesKeys.all(userId)],
  });
}

export function useCreateTrade() {
  const userId = useRequiredUserId();
  const queryClient = useQueryClient();
  return useMutationWithInvalidation<
    CardTradeResponse,
    {
      groupSlug: string;
      counterpartyUserId: string;
      role: CardTradeRole;
      printingId: string;
      cardId?: string;
      quantity: number;
      copyIds?: string[];
    }
  >({
    mutationFn: (data) => createTradeFn({ data }),
    invalidates: (variables) => tradeInvalidationKeys(userId, variables.groupSlug),
    onError: (error, variables) => {
      if (errorStatus(error) === 409) {
        const keys = [
          ...tradeInvalidationKeys(userId),
          friendGroupsKeys.detail(userId, variables.groupSlug),
        ];
        for (const queryKey of keys) {
          void queryClient.invalidateQueries({ queryKey: [...queryKey] });
        }
      }
      reportMutationError(error, queryClient);
    },
  });
}

export function useSetTradeQuantity() {
  // Mounted by the public `/lists/share/$token` route for anonymous viewers, so it
  // must not require a session at render; `userId` is read only for the success-time
  // invalidation keys, where the mutation never runs without a real id.
  const userId = useUserId();
  return useMutationWithInvalidation<
    CardTradeResponse,
    { tradeId: string; quantity: number; groupSlug?: string }
  >({
    mutationFn: (data) =>
      setTradeQuantityFn({ data: { tradeId: data.tradeId, quantity: data.quantity } }),
    invalidates: (variables) => tradeInvalidationKeys(userId ?? "", variables.groupSlug),
  });
}

export function useAcceptTrade() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    CardTradeResponse,
    { tradeId: string; groupSlug?: string; copyIds?: string[] }
  >({
    mutationFn: (data) => acceptTradeFn({ data: { tradeId: data.tradeId, copyIds: data.copyIds } }),
    invalidates: (variables) => tradeInvalidationKeys(userId, variables.groupSlug),
  });
}

export function useDeclineTrade() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<CardTradeResponse, { tradeId: string; groupSlug?: string }>({
    mutationFn: (data) => tradeActionFn({ data: { tradeId: data.tradeId, action: "decline" } }),
    invalidates: (variables) => tradeInvalidationKeys(userId, variables.groupSlug),
  });
}

export function useCancelTrade() {
  // Mounted by the public shared-list route too (see useSetTradeQuantity).
  const userId = useUserId();
  return useMutationWithInvalidation<CardTradeResponse, { tradeId: string; groupSlug?: string }>({
    mutationFn: (data) => tradeActionFn({ data: { tradeId: data.tradeId, action: "cancel" } }),
    invalidates: (variables) => tradeInvalidationKeys(userId ?? "", variables.groupSlug),
  });
}

/** `quantity` settles only part of the row, leaving the rest in flight as a trade of its own; omitted, the whole row settles. */
export function useApplyTradeSync() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    CardTradeResponse,
    {
      tradeId: string;
      targetCollectionId?: string;
      copyIds?: string[];
      quantity?: number;
      groupSlug?: string;
    }
  >({
    mutationFn: (data) =>
      runTradeSettlement(userId, "apply", data, (requestId) =>
        applyTradeSyncFn({
          data: {
            requestId,
            tradeId: data.tradeId,
            targetCollectionId: data.targetCollectionId,
            copyIds: data.copyIds,
            quantity: data.quantity,
          },
        }),
      ),
    invalidates: (variables) => tradeInvalidationKeys(userId, variables.groupSlug),
  });
}

/** Takes the same `quantity` semantics as {@link useApplyTradeSync}. */
export function useSkipTradeSync() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    CardTradeResponse,
    { tradeId: string; quantity?: number; groupSlug?: string }
  >({
    mutationFn: (data) =>
      runTradeSettlement(userId, "skip", data, (requestId) =>
        skipTradeSyncFn({ data: { tradeId: data.tradeId, quantity: data.quantity, requestId } }),
      ),
    invalidates: (variables) => tradeInvalidationKeys(userId, variables.groupSlug),
  });
}

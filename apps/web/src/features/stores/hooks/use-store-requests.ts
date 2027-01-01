import { storeRequestsContract } from "@openrift/shared/contracts/store-requests";
import type { StoreRequest, StoreRequestLine } from "@openrift/shared/contracts/store-requests";
import type { CardTradeResponse } from "@openrift/shared/types/api/card-trade";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { copiesKeys } from "@/features/collections/lib/collections-query-keys";
import { badgesKeys, tradesKeys } from "@/features/groups/lib/groups-query-keys";
import { listsKeys } from "@/features/lists/lib/lists-query-keys";
import { storeCardsQueryOptions } from "@/features/stores/lib/store-cards-queries";
import { STORE_CARD_LISTS_KEY } from "@/features/stores/lib/store-queries";
import {
  storeRequestsKey,
  storeRequestsQueryOptions,
} from "@/features/stores/lib/store-requests-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

export type StoreRequestAnswer = "accept" | "decline" | "cancel" | "settle";

const sendFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; line: StoreRequestLine }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<CardTradeResponse> =>
    apiOrpcClient(storeRequestsContract, context.cookie).send(data),
  );

const answerFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; id: string; action: StoreRequestAnswer }) => input)
  .middleware([withCookies])
  .handler(({ context, data: { action, ...trade } }): Promise<StoreRequest> =>
    apiOrpcClient(storeRequestsContract, context.cookie)[action](trade),
  );

export function useStoreRequests(slug: string) {
  return useQuery(storeRequestsQueryOptions(useRequiredUserId(), slug));
}

export function useSendStoreRequest(slug: string) {
  const userId = useRequiredUserId();
  const queryClient = useQueryClient();
  return useMutationWithInvalidation<CardTradeResponse, StoreRequestLine>({
    mutationFn: (line) => sendFn({ data: { slug, line } }),
    meta: { inlineError: true },
    invalidates: [
      tradesKeys.all(userId),
      badgesKeys.all(userId),
      copiesKeys.all(userId),
      listsKeys.all(userId),
      STORE_CARD_LISTS_KEY,
    ],
    onSettled: (_data, error) => {
      if (error !== null) {
        void queryClient.invalidateQueries({ queryKey: STORE_CARD_LISTS_KEY });
      }
    },
  });
}

export function useAnswerStoreRequest(slug: string) {
  const userId = useRequiredUserId();
  const queryClient = useQueryClient();
  return useMutationWithInvalidation<StoreRequest, { id: string; action: StoreRequestAnswer }>({
    mutationFn: (answer) => answerFn({ data: { slug, ...answer } }),
    invalidates: [
      storeRequestsKey(userId, slug),
      storeCardsQueryOptions(userId, slug).queryKey,
      STORE_CARD_LISTS_KEY,
    ],
    onSettled: (_data, error) => {
      if (error !== null) {
        void queryClient.invalidateQueries({ queryKey: storeRequestsKey(userId, slug) });
      }
    },
  });
}

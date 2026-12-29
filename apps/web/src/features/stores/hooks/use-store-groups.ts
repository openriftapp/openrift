import { storeGroupsContract } from "@openrift/shared/contracts/store-groups";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { friendGroupsKeys } from "@/features/groups/lib/groups-query-keys";
import { storeGroupsQueryOptions } from "@/features/stores/lib/store-groups-queries";
import { STORE_CARD_LISTS_KEY, storeKeys } from "@/features/stores/lib/store-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

interface GroupInput {
  slug: string;
  groupId: string;
}

interface CreateInput {
  slug: string;
  name: string;
  isOpen: boolean;
}

const createFn = createServerFn({ method: "POST" })
  .validator((input: CreateInput) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ groupSlug: string }> =>
    apiOrpcClient(storeGroupsContract, context.cookie).create(data),
  );

const acceptOfferFn = createServerFn({ method: "POST" })
  .validator((input: GroupInput) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ groupSlug: string }> =>
    apiOrpcClient(storeGroupsContract, context.cookie).acceptOffer(data),
  );

const declineOfferFn = createServerFn({ method: "POST" })
  .validator((input: GroupInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeGroupsContract, context.cookie).declineOffer(data);
  });

const joinFn = createServerFn({ method: "POST" })
  .validator((input: GroupInput) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<{ hasJoined: boolean }> =>
    apiOrpcClient(storeGroupsContract, context.cookie).join(data),
  );

export function useStoreGroups(slug: string) {
  return useSuspenseQuery(storeGroupsQueryOptions(useRequiredUserId(), slug));
}

function groupKeys(userId: string, slug: string) {
  return [
    storeGroupsQueryOptions(userId, slug).queryKey,
    storeKeys.store(slug),
    STORE_CARD_LISTS_KEY,
    friendGroupsKeys.all(userId),
  ];
}

export function useCreateStoreGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: CreateInput) => createFn({ data }),
    meta: { inlineError: true },
    invalidates: ({ slug }) => groupKeys(userId, slug),
  });
}

/** Refetches after a failure too, because the offer may have been withdrawn meanwhile. */
function useOfferAnswer<TData>(answer: (data: GroupInput) => Promise<TData>) {
  const userId = useRequiredUserId();
  const queryClient = useQueryClient();
  return useMutationWithInvalidation({
    mutationFn: (data: GroupInput) => answer(data),
    invalidates: ({ slug }) => groupKeys(userId, slug),
    onSettled: (_data, error, { slug }) => {
      if (error !== null) {
        void queryClient.invalidateQueries({
          queryKey: storeGroupsQueryOptions(userId, slug).queryKey,
        });
      }
    },
  });
}

export function useAcceptGroupOffer() {
  return useOfferAnswer((data) => acceptOfferFn({ data }));
}

export function useDeclineGroupOffer() {
  return useOfferAnswer((data) => declineOfferFn({ data }));
}

export function useJoinStoreGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: GroupInput) => joinFn({ data }),
    invalidates: ({ slug }) => groupKeys(userId, slug),
  });
}

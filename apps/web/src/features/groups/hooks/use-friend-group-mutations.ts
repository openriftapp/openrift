import { friendGroupsContract } from "@openrift/shared/contracts/friend-groups";
import type {
  FriendGroupMemberResponse,
  FriendGroupResponse,
} from "@openrift/shared/types/api/friend-group";
import { createServerFn } from "@tanstack/react-start";

import { badgesKeys, friendGroupsKeys } from "@/features/groups/lib/groups-query-keys";
import {
  STORE_CARD_LISTS_KEY,
  STORES_ON_LISTS_KEY,
  storeKeys,
} from "@/features/stores/lib/store-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";

const createGroupFn = createServerFn({ method: "POST" })
  .validator(
    (input: { slug: string; name: string; description?: string | null; generateCode?: boolean }) =>
      input,
  )
  .middleware([withCookies])
  .handler(({ context, data }): Promise<FriendGroupResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).create(data),
  );

const updateGroupFn = createServerFn({ method: "POST" })
  .validator(
    (input: {
      slug: string;
      name?: string;
      description?: string | null;
      newSlug?: string;
      bannerPosition?: number;
      isOpen?: boolean;
    }) => input,
  )
  .middleware([withCookies])
  .handler(({ context, data }): Promise<FriendGroupResponse> => {
    const { slug, newSlug, ...fields } = data;
    // Detailed input: the path slug (current) and the body slug (rename target)
    // are distinct fields, so they ride in separate envelopes.
    return apiOrpcClient(friendGroupsContract, context.cookie).update({
      params: { slug },
      body: { ...fields, slug: newSlug },
    });
  });

const removeBannerFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<FriendGroupResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).removeBanner({ slug }),
  );

const deleteGroupFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(async ({ context, data: slug }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).remove({ slug });
  });

const disableCodeFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<FriendGroupResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).disableCode({ slug }),
  );

const enableCodeFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(({ context, data: slug }): Promise<FriendGroupResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).enableCode({ slug }),
  );

const joinByCodeFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(async ({ context, data: code }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).join({ code });
  });

const acceptInviteFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).acceptInvite(data);
  });

const declineInviteFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).declineInvite(data);
  });

const leaveFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(async ({ context, data: slug }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).leave({ slug });
  });

const offerToStoreFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; storeId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).offerToStore(data);
  });

const withdrawStoreOfferFn = createServerFn({ method: "POST" })
  .validator((input: string) => input)
  .middleware([withCookies])
  .handler(async ({ context, data: slug }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).withdrawStoreOffer({ slug });
  });

const transferOwnershipFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).transferOwnership(data);
  });

const updateRoleFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string; role: "admin" | "member" }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<FriendGroupMemberResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).updateRole(data),
  );

const setRevealedContactsFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string; contactMethodIds: string[] }) => input)
  .middleware([withCookies])
  .handler(({ context, data }): Promise<FriendGroupMemberResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).setRevealedContacts(data),
  );

const setTradeAutoAcceptFn = createServerFn({ method: "POST" })
  .validator(
    (input: {
      slug: string;
      userId: string;
      autoAcceptOffers: boolean;
      autoAcceptRequests: boolean;
    }) => input,
  )
  .middleware([withCookies])
  .handler(({ context, data }): Promise<FriendGroupMemberResponse> =>
    apiOrpcClient(friendGroupsContract, context.cookie).setTradeAutoAccept(data),
  );

const setStoreOnListsFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string; show: boolean }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }): Promise<void> => {
    await apiOrpcClient(friendGroupsContract, context.cookie).setStoreOnLists(data);
  });

const setStoreStockEmailsFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string; enabled: boolean }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }): Promise<void> => {
    await apiOrpcClient(friendGroupsContract, context.cookie).setStoreStockEmails(data);
  });

const kickMemberFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; userId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(friendGroupsContract, context.cookie).kickMember(data);
  });

export function useCreateFriendGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (body: {
      slug: string;
      name: string;
      description?: string | null;
      generateCode?: boolean;
    }) => createGroupFn({ data: body }),
    invalidates: () => [friendGroupsKeys.all(userId)],
  });
}

export function useUpdateFriendGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    FriendGroupResponse,
    {
      slug: string;
      name?: string;
      description?: string | null;
      newSlug?: string;
      bannerPosition?: number;
      isOpen?: boolean;
    }
  >({
    mutationFn: (data) => updateGroupFn({ data }),
    invalidates: (variables) => [
      friendGroupsKeys.all(userId),
      friendGroupsKeys.detail(userId, variables.slug),
      storeKeys.all,
      ...(variables.newSlug ? [friendGroupsKeys.detail(userId, variables.newSlug)] : []),
    ],
  });
}

export function useRemoveFriendGroupBanner() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => removeBannerFn({ data: slug }),
    invalidates: (slug) => [friendGroupsKeys.all(userId), friendGroupsKeys.detail(userId, slug)],
  });
}

export function useDeleteFriendGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => deleteGroupFn({ data: slug }),
    invalidates: () => [friendGroupsKeys.all(userId), storeKeys.all, STORE_CARD_LISTS_KEY],
  });
}

export function useDisableFriendGroupCode() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => disableCodeFn({ data: slug }),
    invalidates: (slug) => [friendGroupsKeys.detail(userId, slug)],
  });
}

export function useEnableFriendGroupCode() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => enableCodeFn({ data: slug }),
    invalidates: (slug) => [friendGroupsKeys.detail(userId, slug)],
  });
}

export function useJoinFriendGroupByCode() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (code: string) => joinByCodeFn({ data: code }),
    invalidates: () => [friendGroupsKeys.all(userId), STORE_CARD_LISTS_KEY],
  });
}

export function useAcceptFriendGroupInvite() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string }>({
    mutationFn: (data) => acceptInviteFn({ data }),
    invalidates: (variables) => [
      friendGroupsKeys.all(userId),
      friendGroupsKeys.detail(userId, variables.slug),
      badgesKeys.all(userId),
    ],
  });
}

export function useDeclineFriendGroupInvite() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string }>({
    mutationFn: (data) => declineInviteFn({ data }),
    invalidates: (variables) => [
      friendGroupsKeys.all(userId),
      friendGroupsKeys.detail(userId, variables.slug),
      badgesKeys.all(userId),
    ],
  });
}

export function useLeaveFriendGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => leaveFn({ data: slug }),
    invalidates: () => [friendGroupsKeys.all(userId), STORE_CARD_LISTS_KEY],
  });
}

export function useOfferGroupToStore() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; storeId: string }) => offerToStoreFn({ data }),
    invalidates: ({ slug }) => [friendGroupsKeys.detail(userId, slug)],
  });
}

export function useWithdrawStoreOffer() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => withdrawStoreOfferFn({ data: slug }),
    invalidates: (slug) => [friendGroupsKeys.detail(userId, slug)],
  });
}

export function useTransferFriendGroupOwnership() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string }>({
    mutationFn: (data) => transferOwnershipFn({ data }),
    invalidates: (variables) => [
      friendGroupsKeys.detail(userId, variables.slug),
      storeKeys.all,
      STORE_CARD_LISTS_KEY,
    ],
  });
}

export function useUpdateFriendGroupRole() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    FriendGroupMemberResponse,
    { slug: string; userId: string; role: "admin" | "member" }
  >({
    mutationFn: (data) => updateRoleFn({ data }),
    invalidates: (variables) => [friendGroupsKeys.detail(userId, variables.slug)],
  });
}

export function useUpdateGroupContactReveal() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    FriendGroupMemberResponse,
    { slug: string; userId: string; contactMethodIds: string[] }
  >({
    mutationFn: (data) => setRevealedContactsFn({ data }),
    invalidates: (variables) => [friendGroupsKeys.detail(userId, variables.slug)],
  });
}

export function useUpdateGroupTradeAutoAccept() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<
    FriendGroupMemberResponse,
    { slug: string; userId: string; autoAcceptOffers: boolean; autoAcceptRequests: boolean }
  >({
    mutationFn: (data) => setTradeAutoAcceptFn({ data }),
    invalidates: (variables) => [friendGroupsKeys.detail(userId, variables.slug)],
  });
}

export function useUpdateGroupStoreOnLists() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string; show: boolean }>({
    mutationFn: (data) => setStoreOnListsFn({ data }),
    invalidates: () => [friendGroupsKeys.all(userId), STORES_ON_LISTS_KEY],
  });
}

export function useUpdateGroupStoreStockEmails() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string; enabled: boolean }>({
    mutationFn: (data) => setStoreStockEmailsFn({ data }),
    invalidates: () => [friendGroupsKeys.all(userId)],
  });
}

export function useKickFriendGroupMember() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation<unknown, { slug: string; userId: string }>({
    mutationFn: (data) => kickMemberFn({ data }),
    invalidates: (variables) => [
      friendGroupsKeys.detail(userId, variables.slug),
      friendGroupsKeys.matches(userId, variables.slug),
    ],
  });
}

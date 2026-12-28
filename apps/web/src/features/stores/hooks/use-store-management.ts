import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import {
  storeClaimConfirmationContract,
  storeManagementContract,
} from "@openrift/shared/contracts/store-management";
import type { StoreProfileInput } from "@openrift/shared/types/api/store-management";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { adminStoresKeys } from "@/features/admin/lib/admin-stores-queries";
import {
  adminStoreClaimsQueryOptions,
  claimConfirmationQueryOptions,
  groupStorePagesQueryOptions,
  myStoresQueryOptions,
  nearbyStoresQueryOptions,
  storeEditQueryOptions,
  storeManagementKeys,
  storeSearchQueryOptions,
} from "@/features/stores/lib/store-management-queries";
import type { Position } from "@/features/stores/lib/store-management-queries";
import { storeKeys } from "@/features/stores/lib/store-queries";
import { useMutationWithInvalidation } from "@/hooks/use-mutation-with-invalidation";
import { useRequiredUserId, useUserId } from "@/hooks/use-session";
import { withCookies } from "@/lib/server-fns/middleware";
import { apiOrpcClient } from "@/lib/server-fns/orpc-client";
import { postMultipart } from "@/lib/server-fns/upload";
import { m } from "@/paraglide/messages.js";

export const STORE_SEARCH_MIN_LENGTH = 2;

export interface StoreProposalInput {
  name: string;
  address: string;
  country: string;
  website: string | null;
  message: string;
}

const claimStoreFn = createServerFn({ method: "POST" })
  .validator((input: { storeSlug: string; message: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).claim(data);
  });

const proposeStoreFn = createServerFn({ method: "POST" })
  .validator((input: StoreProposalInput) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).propose(data);
  });

const withdrawClaimFn = createServerFn({ method: "POST" })
  .validator((input: { id: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).withdraw(data);
  });

const updateProfileFn = createServerFn({ method: "POST" })
  .validator((input: StoreProfileInput & { slug: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).updateProfile(data);
  });

const removeLogoFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).removeLogo(data);
  });

const addGroupFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; groupId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).addGroup(data);
  });

const removeGroupFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; groupId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).removeGroup(data);
  });

const joinGroupFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; groupId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).joinGroup(data);
  });

const confirmGroupPageFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; storeId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).confirmGroupPage(data);
  });

const removeGroupPageFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string; storeId: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(storeManagementContract, context.cookie).removeGroupPage(data);
  });

const answerClaimFn = createServerFn({ method: "POST" })
  .validator((input: { token: string; answer: "confirmed" | "denied" }) => input)
  .handler(async ({ data }) => {
    await apiOrpcClient(storeClaimConfirmationContract).answer(data);
  });

const sendConfirmationFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; email: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).sendConfirmation(data);
  });

const approveClaimFn = createServerFn({ method: "POST" })
  .validator((input: { id: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).approve(data);
  });

const rejectClaimFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; note: string | null }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).reject(data);
  });

const removeOwnerFn = createServerFn({ method: "POST" })
  .validator((input: { slug: string }) => input)
  .middleware([withCookies])
  .handler(async ({ context, data }) => {
    await apiOrpcClient(adminStoresContract, context.cookie).removeOwner(data);
  });

/** Not suspenseful: a store page renders for everyone first. */
export function useMyStores() {
  const userId = useUserId();
  return useQuery({ ...myStoresQueryOptions(userId ?? ""), enabled: userId !== null });
}

export function useStoreEdit(slug: string) {
  return useSuspenseQuery(storeEditQueryOptions(useRequiredUserId(), slug));
}

export function useGroupStorePages(slug: string) {
  return useSuspenseQuery(groupStorePagesQueryOptions(useRequiredUserId(), slug));
}

export function useStoreSearch(term: string) {
  const trimmed = term.trim();
  return useQuery({
    ...storeSearchQueryOptions(trimmed),
    enabled: trimmed.length >= STORE_SEARCH_MIN_LENGTH,
    placeholderData: keepPreviousData,
  });
}

export function useNearbyStores(position: Position | null) {
  return useQuery({
    ...nearbyStoresQueryOptions(position ?? { latitude: 0, longitude: 0 }),
    enabled: position !== null,
  });
}

export function useClaimConfirmation(token: string) {
  return useSuspenseQuery(claimConfirmationQueryOptions(token));
}

export function useAdminStoreClaims() {
  return useSuspenseQuery(adminStoreClaimsQueryOptions);
}

export function useClaimStore() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    meta: { inlineError: true },
    mutationFn: (data: { storeSlug: string; message: string }) => claimStoreFn({ data }),
    invalidates: [storeManagementKeys.mine(userId)],
  });
}

export function useProposeStore() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    meta: { inlineError: true },
    mutationFn: (data: StoreProposalInput) => proposeStoreFn({ data }),
    invalidates: [storeManagementKeys.mine(userId)],
  });
}

export function useWithdrawClaim() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (id: string) => withdrawClaimFn({ data: { id } }),
    invalidates: [storeManagementKeys.mine(userId)],
  });
}

function pageKeys(userId: string, slug: string) {
  return [storeManagementKeys.edit(userId, slug), storeKeys.store(slug)];
}

export function useUpdateStoreProfile() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: StoreProfileInput & { slug: string }) => updateProfileFn({ data }),
    invalidates: ({ slug }) => pageKeys(userId, slug),
  });
}

const LOGO_ERRORS: Record<number, () => string> = {
  400: m.stores_logo_error_type,
  413: m.stores_logo_error_size,
  429: m.stores_logo_error_quota,
};

export function useUploadStoreLogo() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    meta: { inlineError: true },
    mutationFn: ({ slug, file }: { slug: string; file: File }) => {
      const body = new FormData();
      body.append("file", file);
      return postMultipart<{ logoUrl: string }>(
        `/api/v1/stores/${encodeURIComponent(slug)}/logo`,
        body,
        { messageForStatus: (status) => LOGO_ERRORS[status]?.() ?? m.stores_logo_error_generic() },
      );
    },
    invalidates: ({ slug }) => pageKeys(userId, slug),
  });
}

export function useRemoveStoreLogo() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => removeLogoFn({ data: { slug } }),
    invalidates: (slug) => pageKeys(userId, slug),
  });
}

export function useAddStoreGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; groupId: string }) => addGroupFn({ data }),
    invalidates: ({ slug }) => pageKeys(userId, slug),
  });
}

export function useRemoveStoreGroup() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; groupId: string }) => removeGroupFn({ data }),
    invalidates: ({ slug }) => pageKeys(userId, slug),
  });
}

export function useJoinStoreGroup() {
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; groupId: string }) => joinGroupFn({ data }),
    invalidates: [],
  });
}

export function useConfirmGroupStorePage() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; storeId: string }) => confirmGroupPageFn({ data }),
    invalidates: ({ slug }) => [storeManagementKeys.groupPages(userId, slug)],
  });
}

export function useRemoveGroupStorePage() {
  const userId = useRequiredUserId();
  return useMutationWithInvalidation({
    mutationFn: (data: { slug: string; storeId: string }) => removeGroupPageFn({ data }),
    invalidates: ({ slug }) => [storeManagementKeys.groupPages(userId, slug)],
  });
}

export function useAnswerClaim() {
  const queryClient = useQueryClient();
  return useMutationWithInvalidation({
    mutationFn: (data: { token: string; answer: "confirmed" | "denied" }) =>
      answerClaimFn({ data }),
    // Someone else at the store may have answered first; the page then shows their answer.
    meta: { inlineError: true },
    onError: (_error, { token }) =>
      queryClient.invalidateQueries({ queryKey: claimConfirmationQueryOptions(token).queryKey }),
    invalidates: ({ token }) => [claimConfirmationQueryOptions(token).queryKey],
  });
}

export function useSendClaimConfirmation() {
  return useMutationWithInvalidation({
    mutationFn: (data: { id: string; email: string }) => sendConfirmationFn({ data }),
    invalidates: [storeManagementKeys.adminClaims],
  });
}

export function useApproveClaim() {
  return useMutationWithInvalidation({
    mutationFn: (id: string) => approveClaimFn({ data: { id } }),
    invalidates: [storeManagementKeys.adminClaims, adminStoresKeys.all],
  });
}

export function useRejectClaim() {
  return useMutationWithInvalidation({
    meta: { inlineError: true },
    mutationFn: (data: { id: string; note: string | null }) => rejectClaimFn({ data }),
    invalidates: [storeManagementKeys.adminClaims],
  });
}

export function useRemoveStoreOwner() {
  return useMutationWithInvalidation({
    mutationFn: (slug: string) => removeOwnerFn({ data: { slug } }),
    invalidates: [storeManagementKeys.adminClaims, adminStoresKeys.all],
  });
}

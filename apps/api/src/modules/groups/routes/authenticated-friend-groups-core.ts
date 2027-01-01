import { friendGroupsContract } from "@openrift/shared/contracts/friend-groups";
import type {
  FriendGroupDetailResponse,
  FriendGroupListResponse,
  FriendGroupResponse,
} from "@openrift/shared/types/api/friend-group";
import { isStoreStockEmailEnabled } from "@openrift/shared/types/api/preferences";
import { implement } from "@orpc/server";

import { conflict } from "../../../errors.js";
import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { isUniqueViolationOn } from "../../../lib/pg-errors.js";
import { withUniqueShareToken } from "../../../lib/share-token.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { expandRuleListCounts } from "../../lists/lib/list-counts.js";
import {
  COLLECTION_COVER_COUNT,
  canSeeCode,
  groupCovers,
  toCollectionShare,
  toGroup,
  toGroupSummary,
  toMember,
  toOutgoingRequest,
  toRequest,
  toShare,
} from "../lib/friend-group-presenters.js";
import { hasRole, loadGroupBySlug, loadGroupForMember, requireRole } from "../lib/group-access.js";
import { loadGroupStore, purgePageOfGroup } from "../services/group-store.js";
import { requestToJoinGroup } from "../services/join-request.js";

/** Null for a group without a store and for the store's own people, who have no choice to make. */
async function storeChoicesOf(
  repos: ApiContext["repos"],
  storeId: string | null,
  membership: { userId: string; isStoreStaff: boolean },
): Promise<{ showsOnLists: boolean | null; getsStockEmails: boolean }> {
  if (storeId === null || membership.isStoreStaff) {
    return { showsOnLists: null, getsStockEmails: false };
  }
  const [choice, prefs] = await Promise.all([
    repos.storeRequests.memberChoice(membership.userId, storeId),
    repos.userPreferences.getByUserId(membership.userId),
  ]);
  return {
    showsOnLists: choice.isShowingOnLists,
    getsStockEmails:
      choice.isGettingStockEmails && isStoreStockEmailEnabled(prefs?.data.emailNotifications),
  };
}

async function rejectTakenSlug<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolationOn(error, "uq_friend_groups_slug")) {
      throw conflict("Slug already in use");
    }
    throw error;
  }
}

const os = implement(friendGroupsContract).$context<ApiContext>().use(requireAuthedUser);

export const friendGroupsCoreRouter = {
  list: os.list.handler(async ({ context }): Promise<FriendGroupListResponse> => {
    const userId = context.userId;
    const { friendGroups } = context.repos;
    const [groups, requests] = await Promise.all([
      friendGroups.listGroupsForUser(userId),
      friendGroups.listOwnRequestsForUser(userId),
    ]);
    return {
      items: groups.map((row) => toGroupSummary(row)),
      outgoingRequests: requests.map((row) => toOutgoingRequest(row)),
    };
  }),

  create: os.create.handler(async ({ input, context }): Promise<FriendGroupResponse> => {
    const userId = context.userId;
    const { friendGroups } = context.repos;

    if (await friendGroups.getBySlug(input.slug)) {
      throw conflict("Slug already in use");
    }

    const group = await rejectTakenSlug(() =>
      withUniqueShareToken(
        (code) =>
          friendGroups.createWithOwner(
            {
              slug: input.slug,
              name: input.name,
              description: input.description ?? null,
              code: input.generateCode ? code : null,
            },
            userId,
          ),
        { constraint: "uq_friend_groups_code" },
      ),
    );
    return toGroup(group, true);
  }),

  join: os.join.handler(async ({ input, context }): Promise<void> => {
    const group = await context.repos.friendGroups.getByCode(input.code);
    assertFound(group, "No group matches that code");
    await requestToJoinGroup(context, group);
  }),

  get: os.get.handler(async ({ input, context }): Promise<FriendGroupDetailResponse> => {
    const viewerId = context.userId;
    const { friendGroups, lists, cardTrades, copies, printingImages } = context.repos;

    const group = await loadGroupBySlug(context.repos, input.slug);

    const [membership, invite] = await Promise.all([
      friendGroups.getMembership(group.id, viewerId),
      friendGroups.getInvite(group.id, viewerId),
    ]);

    if (!membership && invite?.direction === "request") {
      return {
        group: toGroup(group, false),
        store: null,
        storeOffer: null,
        viewerStatus: "pending",
        viewerRole: null,
        viewerShowsStoreOnLists: null,
        viewerGetsStoreStockEmails: false,
        members: [],
        shares: [],
        collectionShares: [],
        pendingRequests: [],
        cardsTradedCount: 0,
        cardsTradedByMember: {},
      };
    }

    assertFound(membership, "Group not found");

    const isAdmin = hasRole(membership.role, "admin");
    const [
      members,
      shares,
      collectionShares,
      pendingRequests,
      contactsByUser,
      cardsTradedCount,
      cardsTradedByMember,
      store,
      offeredTo,
      storeChoices,
    ] = await Promise.all([
      friendGroups.listMembers(group.id),
      friendGroups.listSharesForGroup(group.id),
      friendGroups.collectionSharesForGroup(group.id),
      isAdmin ? friendGroups.listRequestsForGroup(group.id) : Promise.resolve([]),
      friendGroups.getRevealedContactsForMembers(group.id),
      cardTrades.countCompletedCardsInGroup(group.id),
      cardTrades.countTradedCardsWithViewerInGroup(group.id, viewerId),
      loadGroupStore(context.repos, group),
      membership.role === "owner" && group.storeId === null
        ? context.repos.storeGroups.offeredTo(group.id, viewerId)
        : undefined,
      storeChoicesOf(context.repos, group.storeId, membership),
    ]);

    // The materialized `entryCount` counts only manual rows, so rule-based lists
    // report 0. Expand just those lists (manual lists are already exact) to show
    // their real size — the same expansion the list detail page uses.
    const [expandedCounts, shareCovers] = await Promise.all([
      expandRuleListCounts(lists, shares),
      copies.coverPrintingsAcross(
        collectionShares.map((row) => row.collectionId),
        COLLECTION_COVER_COUNT,
      ),
    ]);
    const coversByCollection = groupCovers(shareCovers);
    const landscapeIds = await printingImages.landscapeImageIds(
      shareCovers.map((cover) => cover.imageId),
    );

    return {
      group: toGroup(group, canSeeCode(membership.role)),
      store,
      storeOffer: offeredTo === undefined ? null : { storeName: offeredTo },
      viewerStatus: "member",
      viewerRole: membership.role,
      viewerShowsStoreOnLists: storeChoices.showsOnLists,
      viewerGetsStoreStockEmails: storeChoices.getsStockEmails,
      members: members.map((row) => toMember(row, contactsByUser.get(row.userId) ?? [])),
      shares: shares.map((row) =>
        toShare({ ...row, entryCount: expandedCounts.get(row.listId) ?? row.entryCount }),
      ),
      collectionShares: collectionShares.map((row) =>
        toCollectionShare(row, coversByCollection.get(row.collectionId), landscapeIds),
      ),
      pendingRequests: pendingRequests.map((row) => toRequest(row)),
      cardsTradedCount,
      cardsTradedByMember: Object.fromEntries(cardsTradedByMember),
    };
  }),

  // Detailed input: path `slug` (current) and body `slug` (rename target) are
  // distinct, so they're kept in separate `params` / `body` envelopes.
  update: os.update.handler(async ({ input, context }): Promise<FriendGroupResponse> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;
    const { slug } = input.params;
    const body = input.body;

    const ctx = await loadGroupForMember(context.repos, slug, viewerId);
    requireRole(ctx.membership, "admin");
    if (body.isOpen !== undefined) {
      requireRole(ctx.membership, "owner");
      if (ctx.group.storeId === null) {
        throw conflict("Only a group run by a store can be open to everyone");
      }
    }

    const isRename = Boolean(body.slug) && body.slug !== ctx.group.slug;
    if (body.slug && isRename) {
      // Exact-slug check on purpose: another group's stale rename alias must
      // not block taking a freed slug (current slugs win on lookup anyway).
      const existing = await friendGroups.getBySlug(body.slug);
      if (existing) {
        throw conflict("Slug already in use");
      }
    }

    const patched = await rejectTakenSlug(() =>
      friendGroups.update(ctx.group.id, {
        slug: body.slug,
        // A rename keeps the old slug as a lookup alias so bookmarks and
        // in-flight trade emails keep resolving.
        ...(isRename ? { previousSlug: ctx.group.slug } : {}),
        name: body.name,
        description: body.description ?? undefined,
        bannerPosition: body.bannerPosition,
        isOpen: body.isOpen,
        updatedAt: new Date(),
      }),
    );
    assertFound(patched, "Group not found");
    await purgePageOfGroup(context, patched);
    return toGroup(patched, true);
  }),

  remove: os.remove.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    requireRole(ctx.membership, "owner");

    assertExisted(await friendGroups.deleteById(ctx.group.id), "Group not found");
    await purgePageOfGroup(context, ctx.group);
  }),

  disableCode: os.disableCode.handler(async ({ input, context }): Promise<FriendGroupResponse> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    requireRole(ctx.membership, "admin");

    const updated = await friendGroups.setCode(ctx.group.id, null);
    assertFound(updated, "Group not found");
    return toGroup(updated, true);
  }),

  enableCode: os.enableCode.handler(async ({ input, context }): Promise<FriendGroupResponse> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    requireRole(ctx.membership, "admin");

    const updated = await withUniqueShareToken((code) => friendGroups.setCode(ctx.group.id, code), {
      constraint: "uq_friend_groups_code",
    });
    assertFound(updated, "Group not found");
    return toGroup(updated, true);
  }),
};

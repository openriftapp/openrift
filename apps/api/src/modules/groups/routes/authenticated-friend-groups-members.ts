import { friendGroupsContract } from "@openrift/shared/contracts/friend-groups";
import { canManageMember } from "@openrift/shared/friend-group-roles";
import type {
  FriendGroupMemberDetailResponse,
  FriendGroupMemberResponse,
} from "@openrift/shared/types/api/friend-group";
import { isStoreStockEmailEnabled } from "@openrift/shared/types/api/preferences";
import { implement } from "@orpc/server";
import type { Hono } from "hono";

import { badRequest, conflict, forbidden, notFound } from "../../../errors.js";
import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { mountPerUserHourlyLimit } from "../../../middleware/user-rate-limit.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import type { Variables } from "../../../types.js";
import { expandRuleListCounts } from "../../lists/lib/list-counts.js";
import {
  COLLECTION_COVER_COUNT,
  groupCovers,
  toCollectionShare,
  toMember,
  toShare,
} from "../lib/friend-group-presenters.js";
import { loadGroupBySlug, loadGroupForMember, requireRole } from "../lib/group-access.js";
import type { GroupMember } from "../repositories/friend-groups-shared.js";
import { purgePageOfGroup } from "../services/group-store.js";

/** The store's people come and go with its People list, not through the group. */
function assertNotStoreStaff(membership: GroupMember): void {
  if (membership.isStoreStaff) {
    throw conflict("This person runs the store. Change that in the store's People section");
  }
}

/** The store whose choice the viewer may change: their own, in a group that a store runs. */
async function ownStoreChoiceTarget(
  repos: ApiContext["repos"],
  viewerId: string,
  input: { slug: string; userId: string },
): Promise<string> {
  if (input.userId !== viewerId) {
    throw forbidden("Members can only edit their own settings");
  }
  const { group, membership } = await loadGroupForMember(repos, input.slug, viewerId);
  if (group.storeId === null || membership.isStoreStaff) {
    throw notFound("Store not found");
  }
  return group.storeId;
}

const os = implement(friendGroupsContract).$context<ApiContext>().use(requireAuthedUser);

export const friendGroupsMembersRouter = {
  acceptInvite: os.acceptInvite.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;
    const targetUserId = input.userId;

    const group = await loadGroupBySlug(context.repos, input.slug);
    const invite = await friendGroups.getInvite(group.id, targetUserId);
    assertFound(invite, "No pending invite");

    requireRole(await friendGroups.getMembership(group.id, viewerId), "admin");

    // Add the member and consume the invite atomically so a failure can't
    // leave a member without clearing the pending invite (or vice versa).
    // Visibility is opt-in: the new member chooses which of their lists to
    // share with the group from the manage page after joining.
    await context.transact(async (repos) => {
      await repos.friendGroups.addMember(group.id, targetUserId, "member");
      await repos.friendGroups.deleteInvite(group.id, targetUserId);
    });

    // After the commit and outside the transaction: approval is otherwise
    // silent, and the service swallows its own errors so a mail failure can
    // never fail an approval that already landed.
    void context.services.notifyMemberOfGroupApproval(context.repos, {
      groupId: group.id,
      groupSlug: group.slug,
      groupName: group.name,
      memberUserId: targetUserId,
    });
  }),

  declineInvite: os.declineInvite.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;
    const targetUserId = input.userId;

    const group = await loadGroupBySlug(context.repos, input.slug);
    const invite = await friendGroups.getInvite(group.id, targetUserId);
    assertFound(invite, "No pending invite");

    if (targetUserId !== viewerId) {
      requireRole(await friendGroups.getMembership(group.id, viewerId), "admin");
    }

    await friendGroups.deleteInvite(group.id, targetUserId);
  }),

  leave: os.leave.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    assertNotStoreStaff(ctx.membership);
    if (ctx.membership.role === "owner") {
      throw conflict("Owner cannot leave without first transferring ownership");
    }

    // Cancel the leaver's live trades in this group (releasing reserved copies)
    // atomically with dropping membership.
    await context.transact(async (trxRepos) => {
      await trxRepos.cardTrades.cancelForDepartingMember(ctx.group.id, viewerId);
      await trxRepos.friendGroups.removeMember(ctx.group.id, viewerId);
    });
  }),

  offerToStore: os.offerToStore.handler(async ({ input, context }): Promise<void> => {
    const { storeGroups, storePages } = context.repos;
    const ctx = await loadGroupForMember(context.repos, input.slug, context.userId);
    requireRole(ctx.membership, "owner");
    if (ctx.group.storeId !== null) {
      throw conflict("A store runs this group already");
    }
    const store = await storePages.getById(input.storeId);
    if (store === undefined || store.orgId === null) {
      throw notFound("Store not found");
    }
    const isNew = await storeGroups.offer(ctx.group.id, store.id, context.userId);
    if (!isNew) {
      return;
    }
    void context.services.notifyStoreOfGroupOffer(context.repos, {
      orgId: store.orgId,
      storeSlug: store.slug,
      storeName: store.name,
      groupName: ctx.group.name,
      offeredByUserId: context.userId,
    });
  }),

  withdrawStoreOffer: os.withdrawStoreOffer.handler(async ({ input, context }): Promise<void> => {
    const ctx = await loadGroupForMember(context.repos, input.slug, context.userId);
    requireRole(ctx.membership, "owner");
    assertExisted(await context.repos.storeGroups.deleteOffer(ctx.group.id), "Offer not found");
  }),

  transferOwnership: os.transferOwnership.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;
    const targetUserId = input.userId;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    requireRole(ctx.membership, "owner");

    if (targetUserId === viewerId) {
      throw badRequest("Cannot transfer to yourself");
    }
    const target = await friendGroups.getMembership(ctx.group.id, targetUserId);
    if (!target) {
      throw badRequest("Target must already be a member");
    }

    const transferred =
      ctx.group.storeId === null
        ? await friendGroups.transferOwnership(ctx.group.id, viewerId, targetUserId)
        : await friendGroups.handBackToMember(ctx.group.id, targetUserId);
    await purgePageOfGroup(context, ctx.group);
    if (!transferred) {
      throw conflict("You no longer own this group");
    }
  }),

  updateRole: os.updateRole.handler(
    async ({ input, context }): Promise<FriendGroupMemberResponse> => {
      const viewerId = context.userId;
      const { friendGroups } = context.repos;
      const targetUserId = input.userId;

      const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
      requireRole(ctx.membership, "admin");

      const target = await friendGroups.getMembership(ctx.group.id, targetUserId);
      assertFound(target, "Member not found");
      assertNotStoreStaff(target);
      if (target.role === "owner") {
        throw conflict("Cannot demote the owner");
      }
      if (
        !canManageMember(ctx.membership.role, target.role) ||
        (input.role === "admin" && ctx.membership.role !== "owner")
      ) {
        throw forbidden("Only the owner can change admins");
      }

      const updated = await friendGroups.updateRole(ctx.group.id, targetUserId, input.role);
      assertFound(updated, "Member not found");
      const [members, contactsByUser] = await Promise.all([
        friendGroups.listMembers(ctx.group.id),
        friendGroups.getRevealedContactsForMembers(ctx.group.id),
      ]);
      const enriched = members.find((member) => member.userId === targetUserId);
      assertFound(enriched, "Member not found");
      return toMember(enriched, contactsByUser.get(targetUserId) ?? []);
    },
  ),

  setRevealedContacts: os.setRevealedContacts.handler(
    async ({ input, context }): Promise<FriendGroupMemberResponse> => {
      const viewerId = context.userId;
      const { friendGroups } = context.repos;
      const targetUserId = input.userId;

      if (targetUserId !== viewerId) {
        throw forbidden("Members can only edit their own contacts");
      }
      const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);

      await friendGroups.setRevealedContacts(ctx.group.id, viewerId, input.contactMethodIds);

      const [members, contactsByUser] = await Promise.all([
        friendGroups.listMembers(ctx.group.id),
        friendGroups.getRevealedContactsForMembers(ctx.group.id),
      ]);
      const enriched = members.find((member) => member.userId === viewerId);
      assertFound(enriched, "Member not found");
      return toMember(enriched, contactsByUser.get(viewerId) ?? []);
    },
  ),

  setTradeAutoAccept: os.setTradeAutoAccept.handler(
    async ({ input, context }): Promise<FriendGroupMemberResponse> => {
      const viewerId = context.userId;
      const { friendGroups } = context.repos;

      if (input.userId !== viewerId) {
        throw forbidden("Members can only edit their own trade settings");
      }
      const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);

      await friendGroups.setTradeAutoAccept(ctx.group.id, viewerId, {
        autoAcceptOffers: input.autoAcceptOffers,
        autoAcceptRequests: input.autoAcceptRequests,
      });

      const [members, contactsByUser] = await Promise.all([
        friendGroups.listMembers(ctx.group.id),
        friendGroups.getRevealedContactsForMembers(ctx.group.id),
      ]);
      const enriched = members.find((member) => member.userId === viewerId);
      assertFound(enriched, "Member not found");
      return toMember(enriched, contactsByUser.get(viewerId) ?? []);
    },
  ),

  setStoreOnLists: os.setStoreOnLists.handler(async ({ input, context }): Promise<void> => {
    const storeId = await ownStoreChoiceTarget(context.repos, context.userId, input);
    await context.repos.storeRequests.setMemberChoice(context.userId, storeId, {
      isShowingOnLists: input.show,
    });
  }),

  setStoreStockEmails: os.setStoreStockEmails.handler(async ({ input, context }): Promise<void> => {
    const { storeRequests, userPreferences } = context.repos;
    const viewerId = context.userId;
    const storeId = await ownStoreChoiceTarget(context.repos, context.userId, input);
    if (input.enabled) {
      const prefs = await userPreferences.getByUserId(viewerId);
      // After an unsubscribe, only the store asked for now starts again.
      if (!isStoreStockEmailEnabled(prefs?.data.emailNotifications)) {
        await storeRequests.stopStockEmailsOfOtherStores(viewerId, storeId);
        await userPreferences.upsert(viewerId, { emailNotifications: { storeStock: true } });
      }
    }
    await storeRequests.setMemberChoice(viewerId, storeId, { isGettingStockEmails: input.enabled });
  }),

  kickMember: os.kickMember.handler(async ({ input, context }): Promise<void> => {
    const viewerId = context.userId;
    const { friendGroups } = context.repos;
    const targetUserId = input.userId;

    const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);
    requireRole(ctx.membership, "admin");

    if (targetUserId === viewerId) {
      throw badRequest("Use /leave to remove yourself");
    }
    const target = await friendGroups.getMembership(ctx.group.id, targetUserId);
    assertFound(target, "Member not found");
    assertNotStoreStaff(target);
    if (target.role === "owner") {
      throw conflict("Cannot kick the owner");
    }
    if (!canManageMember(ctx.membership.role, target.role)) {
      throw forbidden("Only the owner can remove admins");
    }

    // Cancel the kicked member's live trades in this group (releasing reserved
    // copies) atomically with dropping membership.
    await context.transact(async (trxRepos) => {
      await trxRepos.cardTrades.cancelForDepartingMember(ctx.group.id, targetUserId);
      await trxRepos.friendGroups.removeMember(ctx.group.id, targetUserId);
    });
  }),

  getMemberDetail: os.getMemberDetail.handler(
    async ({ input, context }): Promise<FriendGroupMemberDetailResponse> => {
      const viewerId = context.userId;
      const { friendGroups, lists, copies, printingImages } = context.repos;
      const counterpartyUserId = input.userId;

      const ctx = await loadGroupForMember(context.repos, input.slug, viewerId);

      const [members, contactsByUser] = await Promise.all([
        friendGroups.listMembers(ctx.group.id),
        friendGroups.getRevealedContactsForMembers(ctx.group.id),
      ]);
      const counterparty = members.find((member) => member.userId === counterpartyUserId);
      assertFound(counterparty, "Member not found");

      const [allShares, allCollectionShares] = await Promise.all([
        friendGroups.listSharesForGroup(ctx.group.id),
        friendGroups.collectionSharesForGroup(ctx.group.id),
      ]);
      const memberShares = allShares.filter((share) => share.userId === counterpartyUserId);
      const memberCollectionShares = allCollectionShares.filter(
        (share) => share.userId === counterpartyUserId,
      );

      // Rule-based lists materialize 0 rows, so expand their real counts here
      // too — the trades page (`get`) does the same.
      const [expandedCounts, shareCovers] = await Promise.all([
        expandRuleListCounts(lists, memberShares),
        copies.coverPrintingsAcross(
          memberCollectionShares.map((share) => share.collectionId),
          COLLECTION_COVER_COUNT,
        ),
      ]);
      const coversByCollection = groupCovers(shareCovers);
      const landscapeIds = await printingImages.landscapeImageIds(
        shareCovers.map((cover) => cover.imageId),
      );

      return {
        member: toMember(counterparty, contactsByUser.get(counterpartyUserId) ?? []),
        shares: memberShares.map((row) =>
          toShare({ ...row, entryCount: expandedCounts.get(row.listId) ?? row.entryCount }),
        ),
        collectionShares: memberCollectionShares.map((row) =>
          toCollectionShare(row, coversByCollection.get(row.collectionId), landscapeIds),
        ),
      };
    },
  ),
};

const STORE_OFFERS_PER_HOUR = 5;

/** Each new offer emails the store's owners. */
export function mountStoreOffersMiddleware(app: Hono<{ Variables: Variables }>): void {
  mountPerUserHourlyLimit(
    app,
    "/api/v1/friend-groups/:slug/store-offer",
    STORE_OFFERS_PER_HOUR,
    "You made several offers already. Please try again in an hour.",
  );
}

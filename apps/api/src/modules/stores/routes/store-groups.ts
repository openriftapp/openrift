import { RESERVED_FRIEND_GROUP_SLUGS } from "@openrift/shared/contracts/friend-groups";
import { storeGroupsContract } from "@openrift/shared/contracts/store-groups";
import { slugifyName } from "@openrift/shared/strings";
import type { StoreGroupsResponse } from "@openrift/shared/types/api/store-groups";
import { implement } from "@orpc/server";

import type { Repos } from "../../../deps.js";
import { forbidden } from "../../../errors.js";
import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { withUniqueShareToken } from "../../../lib/share-token.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { requestToJoinGroup } from "../../groups/services/join-request.js";
import { loadManagedStore } from "../lib/managed-store.js";
import type { ManagedStore } from "../lib/managed-store.js";
import { purgeStorePage } from "../services/purge-store-page.js";

const os = implement(storeGroupsContract).$context<ApiContext>().use(requireAuthedUser);

const SLUG_STEM_LENGTH = 21;

async function freeGroupSlug(repos: Repos, name: string): Promise<string> {
  const stem = slugifyName(name).slice(0, SLUG_STEM_LENGTH).replace(/-+$/u, "");
  const isUsable = stem.length >= 3 && !RESERVED_FRIEND_GROUP_SLUGS.has(stem);
  if (isUsable && (await repos.friendGroups.getBySlug(stem)) === undefined) {
    return stem;
  }
  return `${isUsable ? stem : "store"}-${crypto.randomUUID().slice(0, 8)}`;
}

async function loadOwnedStore(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<ManagedStore> {
  const store = await loadManagedStore(context, slug);
  if (store.viewerRole !== "owner") {
    throw forbidden("Only an owner of the store can decide this");
  }
  return store;
}

export const storeGroupsRouter = {
  list: os.list.handler(async ({ input, context }): Promise<StoreGroupsResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const { storeGroups } = context.repos;
    const [groups, offers] = await Promise.all([
      storeGroups.listForStore(store.id),
      storeGroups.listOffers(store.id),
    ]);
    return {
      storeName: store.name,
      isOwner: store.viewerRole === "owner",
      groups: groups.map(({ id: _id, ...group }) => group),
      offers,
    };
  }),

  create: os.create.handler(async ({ input, context }): Promise<{ groupSlug: string }> => {
    const store = await loadManagedStore(context, input.slug);
    if (input.isOpen && store.viewerRole !== "owner") {
      throw forbidden("Only an owner of the store can open a group to everyone");
    }
    const slug = await freeGroupSlug(context.repos, input.name);
    const group = await withUniqueShareToken(
      (code) =>
        context.repos.storeGroups.create(store.id, {
          slug,
          name: input.name,
          description: null,
          code,
          isOpen: input.isOpen,
        }),
      { constraint: "uq_friend_groups_code" },
    );
    await purgeStorePage(context, store.slug);
    return { groupSlug: group.slug };
  }),

  acceptOffer: os.acceptOffer.handler(
    async ({ input, context }): Promise<{ groupSlug: string }> => {
      const store = await loadOwnedStore(context, input.slug);
      const group = await context.repos.storeGroups.acceptOffer(input.groupId, store.id);
      assertFound(group, "This offer is no longer open");
      await purgeStorePage(context, store.slug);
      return { groupSlug: group.slug };
    },
  ),

  declineOffer: os.declineOffer.handler(async ({ input, context }): Promise<void> => {
    const store = await loadOwnedStore(context, input.slug);
    const deleted = await context.repos.storeGroups.deleteOffer(input.groupId, store.id);
    assertExisted(deleted, "This offer is no longer open");
  }),

  join: os.join.handler(async ({ input, context }): Promise<{ hasJoined: boolean }> => {
    const { friendGroups, storePages } = context.repos;
    const [store, group] = await Promise.all([
      storePages.getBySlug(input.slug),
      friendGroups.getById(input.groupId),
    ]);
    assertFound(group, "Group not found");
    assertExisted(
      store !== undefined && !store.isHidden && group.storeId === store.id,
      "Group not found",
    );
    return await requestToJoinGroup(context, group);
  }),
};

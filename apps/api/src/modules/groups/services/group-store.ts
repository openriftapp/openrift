import type { FriendGroupStore } from "@openrift/shared/types/api/friend-group";

import type { Repos } from "../../../deps.js";
import type { ApiContext } from "../../../orpc/context.js";
import { purgeStorePage } from "../../stores/services/purge-store-page.js";
import type { Group } from "../repositories/friend-groups-shared.js";

type StoreGroup = Pick<Group, "storeId">;

/** What a group shows of the store that runs it. */
export async function loadGroupStore(
  repos: Repos,
  group: StoreGroup,
): Promise<FriendGroupStore | null> {
  if (group.storeId === null) {
    return null;
  }
  const [store, profile] = await Promise.all([
    repos.storeGroups.storeOf(group),
    repos.storeProfiles.get(group.storeId),
  ]);
  if (store === undefined) {
    return null;
  }
  return {
    slug: store.isHidden ? null : store.slug,
    name: store.name,
    address: store.isHidden || store.isAddressHidden ? null : store.address,
    logoUrl: profile?.logoUrl ?? null,
    openingHours: profile?.openingHours ?? null,
  };
}

/** The store's public page shows the group's name and how to join it. */
export async function purgePageOfGroup(context: ApiContext, group: StoreGroup): Promise<void> {
  const store = await context.repos.storeGroups.storeOf(group);
  if (store !== undefined) {
    await purgeStorePage(context, store.slug);
  }
}

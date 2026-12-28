import { conflict } from "../../../errors.js";
import type { ApiContext } from "../../../orpc/context.js";
import type { Group } from "../repositories/friend-groups-shared.js";

/**
 * Joins at once when a store runs the group and opened it; otherwise sends a request.
 * Only a new request emails the admins, so nobody can alert them again by repeating it.
 */
export async function requestToJoinGroup(
  context: Pick<ApiContext, "repos" | "services" | "transact"> & { userId: string },
  group: Group,
): Promise<{ hasJoined: boolean }> {
  const { friendGroups } = context.repos;
  const membership = await friendGroups.getMembership(group.id, context.userId);
  if (membership) {
    throw conflict("You are already a member of that group");
  }
  if (group.storeId !== null && group.isOpen) {
    await context.transact(async (repos) => {
      await repos.friendGroups.addMember(group.id, context.userId, "member");
      await repos.friendGroups.deleteInvite(group.id, context.userId);
    });
    return { hasJoined: true };
  }
  const created = await friendGroups.createInvite(group.id, context.userId, "request");
  if (created) {
    void context.services.notifyAdminsOfGroupJoinRequest(context.repos, {
      groupId: group.id,
      groupSlug: group.slug,
      groupName: group.name,
      requesterUserId: context.userId,
    });
  }
  return { hasJoined: false };
}

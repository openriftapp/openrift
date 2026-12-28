import { conflict } from "../../../errors.js";
import type { ApiContext } from "../../../orpc/context.js";
import type { Group } from "../repositories/friend-groups-shared.js";

/** Only a new request emails the admins, so nobody can alert them again by repeating it. */
export async function requestToJoinGroup(
  context: Pick<ApiContext, "repos" | "services"> & { userId: string },
  group: Group,
): Promise<void> {
  const { friendGroups } = context.repos;
  const membership = await friendGroups.getMembership(group.id, context.userId);
  if (membership) {
    throw conflict("You are already a member of that group");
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
}

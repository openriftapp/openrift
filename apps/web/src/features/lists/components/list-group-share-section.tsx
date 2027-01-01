import type { ListIntent } from "@openrift/shared/types/api/list";

import { GroupVisibilitySection } from "@/features/groups/components/group-visibility-section";
import { StoreDemandNotes } from "@/features/groups/components/store-demand-note";
import {
  useShareListWithFriendGroup,
  useUnshareListFromFriendGroup,
} from "@/features/groups/hooks/use-friend-group-sharing";
import { useFriendGroups } from "@/features/groups/hooks/use-friend-groups";
import { useListGroupShares } from "@/features/lists/hooks/use-list-group-shares";
import { m } from "@/paraglide/messages.js";

export function ListGroupShareSection({ listId, intent }: { listId: string; intent: ListIntent }) {
  const { data: groups } = useFriendGroups();
  const { data: sharedWith } = useListGroupShares(listId);
  const share = useShareListWithFriendGroup();
  const unshare = useUnshareListFromFriendGroup();

  return (
    <div className="flex flex-col gap-3">
      <GroupVisibilitySection
        groups={groups.items}
        sharedGroupIds={new Set(sharedWith.items.map((row) => row.groupId))}
        onShare={(group) => share.mutate({ slug: group.slug, listId })}
        onUnshare={(group) => unshare.mutate({ slug: group.slug, listId })}
        pending={share.isPending || unshare.isPending}
        description={
          intent === "organize"
            ? m.lists_share_groups_description_organize()
            : m.lists_share_groups_description()
        }
        emptyNote={m.lists_share_groups_empty()}
        idPrefix="list-group"
      />
      {intent !== "organize" && <StoreDemandNotes groups={groups.items} />}
    </div>
  );
}

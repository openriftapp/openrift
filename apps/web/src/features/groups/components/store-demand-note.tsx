import { formatDay, todayUtc } from "@openrift/shared/format-date";
import type { FriendGroupSummaryResponse } from "@openrift/shared/types/api/friend-group";

import { useFriendGroupsList } from "@/features/groups/hooks/use-friend-groups";
import { useHydrated } from "@/hooks/use-hydrated";
import { m } from "@/paraglide/messages.js";

/** Tells members what the store that runs a group sees of the lists shared there. */
export function StoreDemandNotes({
  groups,
}: {
  groups: readonly Pick<FriendGroupSummaryResponse, "id" | "name" | "storeDemand">[];
}) {
  const hydrated = useHydrated();
  const noted = groups.flatMap(({ id, name, storeDemand }) =>
    storeDemand === null ? [] : [{ id, group: name, ...storeDemand }],
  );
  if (!hydrated || noted.length === 0) {
    return null;
  }
  const today = todayUtc();
  return noted.map(({ id, group, storeName: store, from }) => (
    <p key={id} className="text-muted-foreground text-sm">
      {from > today
        ? m.store_demand_note_from({ store, group, day: formatDay(from) })
        : m.store_demand_note({ store, group })}
    </p>
  ));
}

export function StoreDemandNote({ slug }: { slug: string }) {
  const { data } = useFriendGroupsList(true);
  return <StoreDemandNotes groups={data?.items.filter((group) => group.slug === slug) ?? []} />;
}

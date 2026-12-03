import { formatRelativeTime } from "@openrift/shared/format-date";
import type { PublicUserBundleListResponse } from "@openrift/shared/types/api/user-share";
import { Link } from "@tanstack/react-router";
import { CheckIcon, GlobeIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { CardLink } from "@/components/ui/card-link";
import { ProfileTileTitle, ViaGroupBadge } from "@/features/groups/components/profile-tile-parts";
import { UserProfilePreviewFan } from "@/features/groups/components/user-profile-preview-fan";
import { listEntryCountLabel } from "@/features/lists/lib/list-entry-count";
import { DATE_WORDS } from "@/lib/date-words";
import { m } from "@/paraglide/messages.js";

function matchLabel(list: PublicUserBundleListResponse): string | null {
  if (list.matchCount === null || list.matchCount === 0) {
    return null;
  }
  return list.intent === "wish"
    ? m.user_profile_match_wish({ count: list.matchCount })
    : m.user_profile_match_trade({ count: list.matchCount });
}

export function UserProfileListTile({
  token,
  list,
  showVisibility,
}: {
  token: string;
  list: PublicUserBundleListResponse;
  showVisibility: boolean;
}) {
  const match = matchLabel(list);
  return (
    <CardLink
      className="gap-2 p-4"
      render={<Link to="/users/share/$token/lists/$listId" params={{ token, listId: list.id }} />}
    >
      <ProfileTileTitle>
        <span className="font-medium break-words">{list.name}</span>
      </ProfileTileTitle>
      {showVisibility ? (
        <div className="flex flex-wrap gap-1.5">
          <VisibilityBadges list={list} />
        </div>
      ) : null}
      <div className="mt-auto flex items-end justify-between gap-4 pt-2">
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="whitespace-nowrap">
            {listEntryCountLabel(list.kind, list.entryCount)} ·{" "}
            {m.user_profile_updated({
              time: formatRelativeTime(list.updatedAt, { words: DATE_WORDS }),
            })}
          </span>
          {match ? (
            <span className="text-success inline-flex items-center gap-1 whitespace-nowrap">
              <CheckIcon className="size-3" />
              {match}
            </span>
          ) : null}
        </div>
        <UserProfilePreviewFan previews={list.previews} />
      </div>
    </CardLink>
  );
}

function VisibilityBadges({ list }: { list: PublicUserBundleListResponse }) {
  return (
    <>
      {list.isPublic ? (
        <Badge size="sm" variant="outline" className="gap-1" title={m.user_profile_public_title()}>
          <GlobeIcon className="size-3" />
          {m.user_profile_public()}
        </Badge>
      ) : null}
      {list.viaGroups.map((group) => (
        <ViaGroupBadge key={group.id} name={group.name} />
      ))}
    </>
  );
}

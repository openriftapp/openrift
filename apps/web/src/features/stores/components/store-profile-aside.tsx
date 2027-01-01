import type { StoreOpeningHours } from "@openrift/shared/contracts/stores";
import type { StoreProfile } from "@openrift/shared/types/api/store";
import { Link } from "@tanstack/react-router";
import { LinkIcon, UsersIcon } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { IconChip } from "@/components/ui/icon-chip";
import { MetaItem } from "@/components/ui/meta-item";
import { SectionHeading } from "@/components/ui/section-heading";
import { TextLink } from "@/components/ui/text-link";
import { useFriendGroupsList } from "@/features/groups/hooks/use-friend-groups";
import { useJoinStoreGroup } from "@/features/stores/hooks/use-store-groups";
import { hoursRowDays, hoursRows, hoursRowTimes } from "@/features/stores/lib/store-hours";
import { storeLinkLabel } from "@/features/stores/lib/store-link-label";
import { useUserId } from "@/hooks/use-session";
import { m } from "@/paraglide/messages.js";

export function StoreProfileAside({ slug, profile }: { slug: string; profile: StoreProfile }) {
  return (
    <>
      {(profile.openingHours !== null || profile.hoursNote !== null) && (
        <OpeningHours week={profile.openingHours} note={profile.hoursNote} />
      )}
      {profile.groups.length > 0 && (
        <section className="flex flex-col gap-4">
          <SectionHeading>{m.stores_groups_heading()}</SectionHeading>
          {profile.groups.map((group) => (
            <PlayerGroup key={group.id} slug={slug} group={group} />
          ))}
        </section>
      )}
      {profile.links.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeading>{m.stores_links_heading()}</SectionHeading>
          <ul className="flex flex-col gap-2">
            {profile.links.map((url) => (
              <li key={url}>
                <MetaItem icon={LinkIcon}>
                  <TextLink
                    className="break-all"
                    render={<ExternalAnchor href={url} rel="noreferrer nofollow" />}
                  >
                    {storeLinkLabel(url)}
                  </TextLink>
                </MetaItem>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function OpeningHours({ week, note }: { week: StoreOpeningHours | null; note: string | null }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading>{m.stores_hours_heading()}</SectionHeading>
      {week !== null && (
        <dl className="flex flex-col gap-1.5">
          {hoursRows(week).map((row) => (
            <div key={row.firstDay} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{hoursRowDays(row)}</dt>
              <dd className="text-right tabular-nums">{hoursRowTimes(row)}</dd>
            </div>
          ))}
        </dl>
      )}
      {note !== null && <p className="text-muted-foreground whitespace-pre-line">{note}</p>}
    </section>
  );
}

type StoreGroup = StoreProfile["groups"][number];

export function PlayerGroup({
  slug,
  group,
  signInRedirect,
}: {
  slug: string;
  group: StoreGroup;
  signInRedirect?: string;
}) {
  const userId = useUserId();

  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <IconChip icon={UsersIcon} tone="neutral" />
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">{group.name}</span>
          <span className="text-muted-foreground text-sm">
            {m.stores_group_members({ count: group.memberCount })}
          </span>
        </div>
      </div>
      {userId === null ? (
        <Link
          rel="nofollow"
          to="/login"
          search={{ redirect: signInRedirect ?? `/stores/${slug}`, email: undefined }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {m.stores_group_sign_in()}
        </Link>
      ) : (
        <JoinGroup slug={slug} group={group} />
      )}
    </div>
  );
}

function JoinGroup({ slug, group }: { slug: string; group: StoreGroup }) {
  const { data: own, isPending } = useFriendGroupsList(true);
  const join = useJoinStoreGroup();
  const joined = own?.items.find((item) => item.id === group.id);

  if (joined !== undefined) {
    return (
      <Link
        to="/groups/$slug"
        params={{ slug: joined.slug }}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {m.stores_group_view()}
      </Link>
    );
  }
  if (!group.isOpen && own?.outgoingRequests.some((request) => request.groupId === group.id)) {
    return <p className="text-muted-foreground text-sm">{m.stores_group_requested()}</p>;
  }
  return (
    <Button
      variant={group.isOpen ? "default" : "outline"}
      size="sm"
      disabled={isPending}
      pending={join.isPending}
      onClick={() => join.mutate({ slug, groupId: group.id })}
    >
      {group.isOpen ? m.stores_group_join_open() : m.stores_group_join()}
    </Button>
  );
}

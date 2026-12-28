import type { StoreGroupsResponse } from "@openrift/shared/types/api/store-groups";
import { Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import {
  PageTopBar,
  PageTopBarActions,
  PageTopBarPrimaryButton,
  PageTopBarSticky,
} from "@/components/layout/page-top-bar";
import { SettingsSection } from "@/components/layout/settings-section";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { SaveError } from "@/components/save-error";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { GroupJoiningField } from "@/features/groups/components/group-joining-field";
import {
  useAcceptGroupOffer,
  useCreateStoreGroup,
  useDeclineGroupOffer,
  useStoreGroups,
} from "@/features/stores/hooks/use-store-groups";
import { memberName } from "@/lib/member-name";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const GROUP_NAME_MAX = 60;

export function StoreGroupsPage({ slug }: { slug: string }) {
  const { data } = useStoreGroups(slug);
  const [isCreating, setIsCreating] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: data.storeName, link: <Link to="/stores/$slug" params={{ slug }} /> },
                { label: m.stores_groups_heading() },
              ]}
            />
          </div>
          <PageTopBarActions>
            <PageTopBarPrimaryButton onClick={() => setIsCreating(true)}>
              <PlusIcon />
              {m.stores_groups_create()}
            </PageTopBarPrimaryButton>
          </PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-10 pt-3 pb-10")}>
        {data.offers.map((offer) => (
          <GroupOffer key={offer.groupId} slug={slug} offer={offer} canAnswer={data.isOwner} />
        ))}
        {data.groups.length === 0 ? (
          <EmptyState
            title={m.stores_groups_none()}
            description={m.stores_groups_none_description()}
          />
        ) : (
          <section className="flex flex-col gap-3">
            <SectionHeading count={data.groups.length}>{m.stores_groups_heading()}</SectionHeading>
            <RowList variant="divided">
              {data.groups.map((group) => (
                <GroupRow key={group.slug} group={group} />
              ))}
            </RowList>
          </section>
        )}
        <SettingsSection
          title={m.stores_groups_rights_title()}
          description={m.stores_groups_rights_description()}
        >
          <dl className="flex flex-col gap-3">
            <Right
              who={m.stores_groups_rights_owners()}
              what={m.stores_groups_rights_owners_can()}
            />
            <Right
              who={m.stores_groups_rights_managers()}
              what={m.stores_groups_rights_managers_can()}
            />
            <Right
              who={m.stores_groups_rights_admins()}
              what={m.stores_groups_rights_admins_can()}
            />
          </dl>
        </SettingsSection>
      </div>
      {isCreating && (
        <CreateGroupDialog
          slug={slug}
          storeName={data.storeName}
          isOwner={data.isOwner}
          onClose={() => setIsCreating(false)}
        />
      )}
    </div>
  );
}

function Right({ who, what }: { who: string; what: string }) {
  return (
    <div>
      <dt className="font-medium">{who}</dt>
      <dd className="text-muted-foreground">{what}</dd>
    </div>
  );
}

function GroupRow({ group }: { group: StoreGroupsResponse["groups"][number] }) {
  return (
    <RowListItem className="flex-wrap justify-between gap-x-6 gap-y-3">
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{group.name}</span>
          {group.pendingRequestCount > 0 && (
            <Badge variant="warning">
              {m.stores_groups_requests({ count: group.pendingRequestCount })}
            </Badge>
          )}
        </span>
        <span className="text-muted-foreground text-sm">
          {[
            m.stores_group_members({ count: group.memberCount }),
            group.isOpen ? m.stores_group_open() : m.stores_group_approval(),
          ].join(" · ")}
        </span>
      </span>
      <span className="flex gap-2">
        {group.pendingRequestCount > 0 && (
          <Link
            to="/groups/$slug/members"
            params={{ slug: group.slug }}
            className={buttonVariants({ size: "sm" })}
          >
            {m.stores_groups_review()}
          </Link>
        )}
        <Link
          to="/groups/$slug"
          params={{ slug: group.slug }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {m.stores_group_view()}
        </Link>
      </span>
    </RowListItem>
  );
}

function GroupOffer({
  slug,
  offer,
  canAnswer,
}: {
  slug: string;
  offer: StoreGroupsResponse["offers"][number];
  canAnswer: boolean;
}) {
  const accept = useAcceptGroupOffer();
  const decline = useDeclineGroupOffer();
  const isBusy = accept.isPending || decline.isPending;
  const { groupId } = offer;

  return (
    <SettingsSection
      title={m.stores_groups_offer_title({ group: offer.name })}
      description={m.stores_groups_offer_description({
        player: memberName(offer.offeredBy),
        members: m.stores_group_members({ count: offer.memberCount }),
      })}
    >
      {canAnswer ? (
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={isBusy}
            pending={accept.isPending}
            onClick={() => accept.mutate({ slug, groupId })}
          >
            {m.stores_groups_offer_accept()}
          </Button>
          <Button
            variant="outline"
            disabled={isBusy}
            pending={decline.isPending}
            onClick={() => decline.mutate({ slug, groupId })}
          >
            {m.stores_groups_offer_decline()}
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground">{m.stores_groups_offer_owner_only()}</p>
      )}
    </SettingsSection>
  );
}

function CreateGroupDialog({
  slug,
  storeName,
  isOwner,
  onClose,
}: {
  slug: string;
  storeName: string;
  isOwner: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const create = useCreateStoreGroup();
  const [name, setName] = useState(storeName.slice(0, GROUP_NAME_MAX));
  const [isOpen, setIsOpen] = useState(isOwner);
  const trimmed = name.trim();

  async function submit() {
    if (trimmed === "") {
      return;
    }
    let created: Awaited<ReturnType<typeof create.mutateAsync>> | undefined;
    const isCreated = await runReportedMutation(async () => {
      created = await create.mutateAsync({ slug, name: trimmed, isOpen });
    });
    if (isCreated && created) {
      void navigate({ to: "/groups/$slug", params: { slug: created.groupSlug } });
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogForm onSubmit={() => void submit()}>
          <DialogHeader>
            <DialogTitle>{m.stores_groups_create()}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            <Field>
              <FieldLabel htmlFor="store-group-name">{m.stores_groups_name()}</FieldLabel>
              <Input
                id="store-group-name"
                value={name}
                maxLength={GROUP_NAME_MAX}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            {isOwner && <GroupJoiningField isOpen={isOpen} onChange={setIsOpen} />}
            <SaveError error={create.error} />
          </div>
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={trimmed === ""} pending={create.isPending}>
              {m.stores_groups_create()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

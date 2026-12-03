import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";
import { useNavigate } from "@tanstack/react-router";
import { KeyIcon, TriangleAlertIcon } from "lucide-react";

import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import { GroupBannerPanel } from "@/features/groups/components/group-banner-panel";
import { GroupDetailsFields } from "@/features/groups/components/group-details-fields";
import { InviteLinkPanel } from "@/features/groups/components/invite-link-panel";
import {
  useEnableFriendGroupCode,
  useUpdateFriendGroup,
} from "@/features/groups/hooks/use-friend-group-mutations";
import { groupSlugError } from "@/features/groups/lib/group-slug";
import { useServerSeededState } from "@/hooks/use-server-seeded-state";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function AdminSettings({ data, slug }: { data: FriendGroupDetailResponse; slug: string }) {
  const navigate = useNavigate();
  const update = useUpdateFriendGroup();
  const enableCode = useEnableFriendGroupCode();

  const [name, setName] = useServerSeededState(data.group.name);
  const [description, setDescription] = useServerSeededState(data.group.description ?? "");
  const [newSlug, setNewSlug] = useServerSeededState(data.group.slug);

  const trimmedName = name.trim();
  const trimmedSlug = newSlug.trim();
  const slugChanged = newSlug !== data.group.slug;
  const nameError = trimmedName.length === 0 ? m.groups_admin_name_required() : null;
  const slugError =
    trimmedSlug.length === 0 ? m.groups_admin_slug_required() : groupSlugError(trimmedSlug);

  async function handleSave() {
    if (nameError || slugError) {
      return;
    }
    const trimmedDescription = description.trim();
    const payload = {
      slug,
      name: trimmedName === data.group.name ? undefined : trimmedName,
      description:
        trimmedDescription === (data.group.description ?? "")
          ? undefined
          : trimmedDescription || null,
      newSlug: slugChanged ? trimmedSlug : undefined,
    };
    let updated: Awaited<ReturnType<typeof update.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      updated = await update.mutateAsync(payload);
    });
    if (ok && updated && slugChanged) {
      void navigate({ to: "/groups/$slug/manage", params: { slug: updated.slug } });
    }
  }

  return (
    <>
      <SettingsSection
        id="group-settings"
        className="scroll-mt-28"
        title={m.groups_admin_settings_title()}
        description={m.groups_admin_settings_description()}
      >
        <GroupDetailsFields
          idPrefix="fg-edit"
          name={name}
          onNameChange={setName}
          nameError={nameError}
          slug={newSlug}
          onSlugChange={setNewSlug}
          slugLabel={m.groups_admin_slug_label()}
          slugError={slugError}
          slugHint={
            slugChanged ? (
              <FieldDescription className="flex items-center gap-1.5">
                <TriangleAlertIcon className="text-warning size-3.5 shrink-0" />
                {m.groups_admin_slug_warning()}
              </FieldDescription>
            ) : null
          }
          description={description}
          onDescriptionChange={setDescription}
          descriptionLabel={m.groups_admin_description_label()}
        />
        <div className="flex justify-end">
          <Button
            onClick={() => void handleSave()}
            disabled={nameError !== null || slugError !== null}
            pending={update.isPending}
          >
            {m.groups_admin_save_changes()}
          </Button>
        </div>
      </SettingsSection>
      <SettingsSection
        id="banner"
        className="scroll-mt-28"
        title={m.groups_manage_toc_banner()}
        description={m.groups_admin_banner_description()}
      >
        <GroupBannerPanel group={data.group} />
      </SettingsSection>
      <SettingsSection
        id="invite-link"
        className="scroll-mt-28"
        title={
          <span className="flex items-center gap-2">
            <KeyIcon className="size-4" />
            {m.groups_invite_link_label()}
          </span>
        }
      >
        {data.group.code ? (
          <InviteLinkPanel slug={slug} code={data.group.code} />
        ) : (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground text-sm">{m.groups_admin_invites_off()}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => enableCode.mutate(slug)}
              pending={enableCode.isPending}
            >
              {m.groups_admin_enable_invites()}
            </Button>
          </div>
        )}
      </SettingsSection>
    </>
  );
}

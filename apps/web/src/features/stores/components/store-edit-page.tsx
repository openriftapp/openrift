import {
  httpsUrlSchema,
  STORE_DESCRIPTION_MAX,
  STORE_HOURS_NOTE_MAX,
  STORE_LINKS_MAX,
  storeProfileInputSchema,
} from "@openrift/shared/contracts/store-management";
import type { StoreOpeningHours } from "@openrift/shared/contracts/stores";
import type { StoreEditResponse } from "@openrift/shared/types/api/store-management";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ImageUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { Suspense, useState } from "react";
import { toast } from "sonner";

import {
  PageTopBar,
  PageTopBarActions,
  PageTopBarPrimaryButton,
  PageTopBarSticky,
} from "@/components/layout/page-top-bar";
import { SettingsRow } from "@/components/layout/settings-row";
import { SettingsSection } from "@/components/layout/settings-section";
import { TopBarBreadcrumbTrail } from "@/components/layout/top-bar-breadcrumb";
import { SaveError } from "@/components/save-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dropzone } from "@/components/ui/dropzone";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { StoreHoursEditor } from "@/features/stores/components/store-hours-editor";
import {
  useAddStoreGroup,
  useRemoveStoreGroup,
  useRemoveStoreLogo,
  useStoreEdit,
  useUpdateStoreProfile,
  useUploadStoreLogo,
} from "@/features/stores/hooks/use-store-management";
import { EMPTY_WEEK } from "@/features/stores/lib/store-hours";
import { storeManagementKeys } from "@/features/stores/lib/store-management-queries";
import { OrganizationMembers } from "@/features/tournaments/components/organization-members";
import { useRequiredUserId } from "@/hooks/use-session";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function StoreEditPage({ slug }: { slug: string }) {
  const { data } = useStoreEdit(slug);
  const update = useUpdateStoreProfile();
  const { profile } = data;

  const [description, setDescription] = useState(profile.description ?? "");
  const [website, setWebsite] = useState(profile.website ?? "");
  const [isShowingHours, setIsShowingHours] = useState(profile.openingHours !== null);
  const [hours, setHours] = useState<StoreOpeningHours>(profile.openingHours ?? EMPTY_WEEK);
  const [hoursNote, setHoursNote] = useState(profile.hoursNote ?? "");
  const [links, setLinks] = useState(profile.links);

  const values = {
    description: description.trim() || null,
    website: website.trim() || null,
    openingHours: isShowingHours ? hours : null,
    hoursNote: hoursNote.trim() || null,
    links: links.map((link) => link.trim()).filter((link) => link !== ""),
  };
  const checked = storeProfileInputSchema.safeParse(values);
  const isWebsiteInvalid =
    values.website !== null &&
    !storeProfileInputSchema.shape.website.safeParse(values.website).success;

  async function save() {
    if (!checked.success) {
      return;
    }
    if (await runReportedMutation(() => update.mutateAsync({ slug, ...checked.data }))) {
      toast.success(m.stores_edit_saved());
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageTopBarSticky width="capped">
        <PageTopBar className="gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <TopBarBreadcrumbTrail
              segments={[
                { label: data.name, link: <Link to="/stores/$slug" params={{ slug }} /> },
                { label: m.stores_edit_page() },
              ]}
            />
          </div>
          <PageTopBarActions>
            <PageTopBarPrimaryButton
              disabled={!checked.success}
              pending={update.isPending}
              onClick={() => void save()}
            >
              {m.common_save()}
            </PageTopBarPrimaryButton>
          </PageTopBarActions>
        </PageTopBar>
      </PageTopBarSticky>

      <div className={cn(PAGE_WIDTH.capped, "px-safe pt-3 pb-10")}>
        <div className="flex max-w-xl flex-col gap-10">
          <LogoSection slug={slug} logoUrl={data.logoUrl} />

          <SettingsSection
            title={m.stores_edit_about()}
            description={
              data.isOnPlatform ? m.stores_edit_listing_note() : m.stores_edit_unlisted_note()
            }
          >
            <Field>
              <FieldLabel htmlFor="store-description">{m.stores_edit_description()}</FieldLabel>
              <Textarea
                id="store-description"
                value={description}
                maxLength={STORE_DESCRIPTION_MAX}
                onChange={(event) => setDescription(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="store-website">{m.stores_website_label()}</FieldLabel>
              <Input
                id="store-website"
                type="url"
                value={website}
                placeholder={data.listedWebsite ?? "https://"}
                aria-invalid={isWebsiteInvalid}
                onChange={(event) => setWebsite(event.target.value)}
              />
              {isWebsiteInvalid && <FieldError>{m.stores_edit_url_invalid()}</FieldError>}
            </Field>
          </SettingsSection>

          <SettingsSection title={m.stores_hours_heading()}>
            <SettingsRow label={m.stores_hours_show()} htmlFor="store-hours-show">
              <Switch
                id="store-hours-show"
                checked={isShowingHours}
                onCheckedChange={(on: boolean) => setIsShowingHours(on)}
              />
            </SettingsRow>
            {isShowingHours && <StoreHoursEditor week={hours} onChange={setHours} />}
            <Field>
              <FieldLabel htmlFor="store-hours-note">{m.stores_hours_note_label()}</FieldLabel>
              <Input
                id="store-hours-note"
                value={hoursNote}
                maxLength={STORE_HOURS_NOTE_MAX}
                placeholder={m.stores_hours_note_placeholder()}
                onChange={(event) => setHoursNote(event.target.value)}
              />
            </Field>
          </SettingsSection>

          <LinksSection links={links} onChange={setLinks} />
          <GroupsSection slug={slug} data={data} />
          <PeopleSection slug={slug} data={data} />
        </div>
      </div>
    </div>
  );
}

function LogoSection({ slug, logoUrl }: { slug: string; logoUrl: string | null }) {
  const upload = useUploadStoreLogo();
  const remove = useRemoveStoreLogo();
  const isBusy = upload.isPending || remove.isPending;

  return (
    <SettingsSection title={m.stores_logo_title()}>
      {logoUrl !== null && (
        <div className="flex items-center justify-between gap-4">
          <ImgWithFallback
            fallback={null}
            src={logoUrl}
            alt={m.stores_logo_title()}
            className="max-h-24 max-w-48 rounded-md object-contain"
          />
          <Button
            variant="ghost"
            size="sm"
            disabled={isBusy}
            pending={remove.isPending}
            onClick={() => remove.mutate(slug)}
          >
            <Trash2Icon />
            {m.stores_logo_remove()}
          </Button>
        </div>
      )}
      <Dropzone
        accept="image/*"
        disabled={isBusy}
        icon={<ImageUpIcon className="text-muted-foreground size-5" />}
        label={upload.isPending ? m.stores_logo_uploading() : m.stores_logo_choose()}
        onFiles={([file]) => {
          if (file !== undefined) {
            upload.mutate({ slug, file });
          }
        }}
      />
      <SaveError error={upload.error} />
    </SettingsSection>
  );
}

function LinksSection({
  links,
  onChange,
}: {
  links: string[];
  onChange: (links: string[]) => void;
}) {
  return (
    <SettingsSection title={m.stores_links_heading()} description={m.stores_links_description()}>
      {links.map((link, index) => {
        const isInvalid = link.trim() !== "" && !httpsUrlSchema.safeParse(link.trim()).success;
        return (
          <Field key={index}>
            <div className="flex items-center gap-2">
              <Input
                type="url"
                value={link}
                placeholder="https://discord.gg/…"
                aria-label={m.stores_links_label({ number: index + 1 })}
                aria-invalid={isInvalid}
                onChange={(event) => onChange(links.with(index, event.target.value))}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={m.stores_links_remove({ number: index + 1 })}
                onClick={() => onChange(links.toSpliced(index, 1))}
              >
                <Trash2Icon />
              </Button>
            </div>
            {isInvalid && <FieldError>{m.stores_links_invalid()}</FieldError>}
          </Field>
        );
      })}
      {links.length < STORE_LINKS_MAX && (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => onChange([...links, ""])}
        >
          <PlusIcon />
          {m.stores_links_add()}
        </Button>
      )}
    </SettingsSection>
  );
}

function PeopleSection({ slug, data }: { slug: string; data: StoreEditResponse }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userId = useRequiredUserId();
  return (
    <SettingsSection title={m.stores_people_title()} description={m.stores_people_description()}>
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <OrganizationMembers
          id={data.organizationId}
          addDescription={m.stores_people_add_description()}
          removeDescription={(name) => m.stores_people_remove_description({ name })}
          onLeft={() => {
            void queryClient.invalidateQueries({ queryKey: storeManagementKeys.mine(userId) });
            void navigate({ to: "/stores/$slug", params: { slug } });
          }}
        />
      </Suspense>
      {data.otherStores.length > 0 && (
        <p className="text-muted-foreground text-sm">
          {m.stores_people_other_stores({ stores: data.otherStores.join(", ") })}
        </p>
      )}
    </SettingsSection>
  );
}

function GroupsSection({ slug, data }: { slug: string; data: StoreEditResponse }) {
  const add = useAddStoreGroup();
  const remove = useRemoveStoreGroup();

  return (
    <SettingsSection title={m.stores_groups_heading()} description={m.stores_groups_description()}>
      {data.groups.length > 0 && (
        <RowList>
          {data.groups.map((group) => (
            <RowListItem key={group.id} className="justify-between">
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium">{group.name}</span>
                {!group.isConfirmed && <Badge variant="warning">{m.stores_groups_waiting()}</Badge>}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                pending={remove.isPending && remove.variables.groupId === group.id}
                onClick={() => remove.mutate({ slug, groupId: group.id })}
              >
                <Trash2Icon />
                {m.stores_groups_remove()}
              </Button>
            </RowListItem>
          ))}
        </RowList>
      )}
      {data.availableGroups.length > 0 ? (
        <Field>
          <FieldLabel htmlFor="store-group">{m.stores_groups_add()}</FieldLabel>
          <SimpleSelect
            id="store-group"
            items={data.availableGroups.map((group) => ({ value: group.id, label: group.name }))}
            value={null}
            placeholder={m.stores_groups_choose()}
            disabled={add.isPending}
            className="w-full"
            onChange={(groupId) => add.mutate({ slug, groupId })}
          />
          <FieldDescription>{m.stores_groups_consent()}</FieldDescription>
        </Field>
      ) : (
        data.groups.length === 0 && (
          <p className="text-muted-foreground">{m.stores_groups_none()}</p>
        )
      )}
    </SettingsSection>
  );
}

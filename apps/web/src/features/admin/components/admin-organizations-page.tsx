import { pluralize } from "@openrift/shared/strings";
import type { OrganizationSummaryResponse } from "@openrift/shared/types/api/tournament";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { EmptyState } from "@/components/empty-state";
import { SettingsSection } from "@/components/layout/settings-section";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { SimpleSelect } from "@/components/ui/simple-select";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { useAdminUsers } from "@/features/admin/hooks/use-admin-users";
import {
  useAdminCreateOrganization,
  useAdminDeleteOrganization,
  useAdminOrganizations,
  useAdminUpdateOrganization,
} from "@/features/tournaments/hooks/use-organizations";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function EditOrgDialog({ org }: { org: OrganizationSummaryResponse }) {
  const updateOrg = useAdminUpdateOrganization();
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState(org.slug);
  const [name, setName] = useState(org.name);
  const [description, setDescription] = useState(org.description ?? "");

  function handleOpenChange(next: boolean) {
    if (next) {
      setSlug(org.slug);
      setName(org.name);
      setDescription(org.description ?? "");
    }
    setOpen(next);
  }

  async function handleSave() {
    if (!slug.trim() || !name.trim()) {
      return;
    }
    const trimmedDescription = description.trim() || null;
    if (
      await runReportedMutation(() =>
        updateOrg.mutateAsync({
          id: org.id,
          slug: slug.trim(),
          name: name.trim(),
          description: trimmedDescription,
        }),
      )
    ) {
      setOpen(false);
      toast.success("Organization updated");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button size="sm" variant="ghost" />}>Edit</DialogTrigger>
      <DialogContent>
        <DialogForm onSubmit={() => void handleSave()}>
          <DialogHeader>
            <DialogTitle>Edit organization</DialogTitle>
            <DialogDescription>
              Owner {org.ownerName ?? "(no display name)"}. Owners are managed through the
              organization&apos;s member roles.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`edit-org-slug-${org.id}`}>Slug</FieldLabel>
              <Input
                id={`edit-org-slug-${org.id}`}
                value={slug}
                onChange={(event) => setSlug(event.target.value.toLowerCase())}
                className="font-mono"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`edit-org-name-${org.id}`}>Name</FieldLabel>
              <Input
                id={`edit-org-name-${org.id}`}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`edit-org-desc-${org.id}`}>Description</FieldLabel>
              <Input
                id={`edit-org-desc-${org.id}`}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Optional"
              />
            </Field>
          </div>
          <DialogFooter>
            <DialogCancel />
            <Button
              type="submit"
              disabled={!slug.trim() || !name.trim()}
              pending={updateOrg.isPending}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

function OrgRow({ org }: { org: OrganizationSummaryResponse }) {
  const deleteOrg = useAdminDeleteOrganization();

  return (
    <RowListItem className="flex-wrap justify-between gap-2">
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          <span className="font-medium">{org.name}</span>
          <Badge variant="outline" className="font-mono">
            {org.slug}
          </Badge>
        </span>
        <span className="text-muted-foreground text-sm">
          Owner {org.ownerName ?? "(no display name)"} · {org.memberCount}{" "}
          {pluralize(org.memberCount, "member")}
        </span>
      </span>
      <span className="-mr-2 flex items-center gap-1">
        <EditOrgDialog org={org} />
        <Link
          to="/organizations/$id"
          params={{ id: org.id }}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Members
        </Link>
        <ConfirmActionButton
          title={`Delete ${org.name}?`}
          description="This cannot be undone."
          confirmLabel="Delete"
          onConfirm={() => deleteOrg.mutateAsync(org.id)}
          trigger={<Button size="sm" variant="ghost-destructive" />}
        >
          Delete
        </ConfirmActionButton>
      </span>
    </RowListItem>
  );
}

export function AdminOrganizationsPage() {
  const { data } = useAdminOrganizations();
  const { data: usersData } = useAdminUsers();
  const createOrg = useAdminCreateOrganization();

  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");

  const userItems = usersData.users
    .toSorted((a, b) => a.email.localeCompare(b.email))
    .map((user) => ({
      value: user.id,
      label: user.name ? `${user.email} (${user.name})` : user.email,
    }));

  async function handleCreate() {
    if (!slug.trim() || !name.trim() || !ownerUserId) {
      return;
    }
    const trimmedDescription = description.trim() || null;
    if (
      await runReportedMutation(() =>
        createOrg.mutateAsync({
          slug: slug.trim(),
          name: name.trim(),
          description: trimmedDescription,
          ownerUserId,
        }),
      )
    ) {
      setSlug("");
      setName("");
      setDescription("");
      setOwnerUserId("");
      toast.success("Organization created");
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <AdminPageTopBar title="Organizations" />
      <SettingsSection title="Create organization">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="org-slug">Slug</FieldLabel>
            <Input
              id="org-slug"
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              placeholder="rift-league"
              className="font-mono"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="org-name">Name</FieldLabel>
            <Input
              id="org-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Rift League"
            />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="org-desc">Description</FieldLabel>
            <Input
              id="org-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
            />
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor="org-owner">Owner</FieldLabel>
            <SimpleSelect
              id="org-owner"
              items={userItems}
              value={ownerUserId === "" ? null : ownerUserId}
              onChange={setOwnerUserId}
              label="Owner"
              placeholder="Select owner..."
              className="w-full"
            />
          </Field>
        </div>
        <Button
          className="w-fit"
          disabled={!slug.trim() || !name.trim() || !ownerUserId}
          pending={createOrg.isPending}
          onClick={() => void handleCreate()}
        >
          Create
        </Button>
      </SettingsSection>

      <SettingsSection title="Organizations">
        {data.items.length === 0 ? (
          <EmptyState title="No organizations yet" />
        ) : (
          <RowList variant="divided">
            {data.items.map((org) => (
              <OrgRow key={org.id} org={org} />
            ))}
          </RowList>
        )}
      </SettingsSection>
    </div>
  );
}

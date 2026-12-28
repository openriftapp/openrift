import { organizationRoleSchema } from "@openrift/shared/contracts/organizations";
import type { OrganizationRole } from "@openrift/shared/types/api/tournament";
import type { ReactNode } from "react";
import { useState } from "react";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { SaveError } from "@/components/save-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardList } from "@/components/ui/card-list";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import {
  useAddOrganizationMember,
  useOrganization,
  useRemoveOrganizationMember,
  useUpdateOrganizationMemberRole,
} from "@/features/tournaments/hooks/use-organizations";
import { organizationRoleLabels } from "@/features/tournaments/lib/tournament-display";
import { useRequiredUserId } from "@/hooks/use-session";
import { memberName } from "@/lib/member-name";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

/** The server enforces the last-owner guard, not this list. */
function memberRoleItems(): { value: OrganizationRole; label: string }[] {
  const labels = organizationRoleLabels();
  return organizationRoleSchema.options.map((value) => ({ value, label: labels[value] }));
}

export function OrganizationMembers({
  id,
  title,
  addDescription,
  removeDescription,
  onLeft,
}: {
  id: string;
  /** Shares a row with the add button. */
  title?: ReactNode;
  addDescription: string;
  removeDescription: (name: string) => string;
  /** Called after someone removed themselves and so lost access. */
  onLeft?: () => void;
}) {
  const userId = useRequiredUserId();
  const { data } = useOrganization(id);
  const addMember = useAddOrganizationMember();
  const removeMember = useRemoveOrganizationMember();
  const updateMemberRole = useUpdateOrganizationMemberRole();

  const isOwner = data.viewerRole === "owner";
  const canManage = data.viewerRole === "owner" || data.viewerRole === "manager";

  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>("manager");
  const [memberToRemove, setMemberToRemove] = useState<{ userId: string; name: string } | null>(
    null,
  );

  // Owners may grant any role; managers can't hand out (or revoke) ownership.
  const allRoleItems = memberRoleItems();
  const roleItems = isOwner ? allRoleItems : allRoleItems.filter((item) => item.value !== "owner");

  async function handleAddMember() {
    if (await runReportedMutation(() => addMember.mutateAsync({ id, email: email.trim(), role }))) {
      setAddOpen(false);
      setEmail("");
    }
  }

  async function handleRemoveMember() {
    if (!memberToRemove) {
      return;
    }
    if (
      await runReportedMutation(() =>
        removeMember.mutateAsync({ id, userId: memberToRemove.userId }),
      )
    ) {
      setMemberToRemove(null);
      if (memberToRemove.userId === userId) {
        onLeft?.();
      }
    }
  }

  return (
    <>
      {(title !== undefined || canManage) && (
        <div className="flex items-center justify-between gap-2">
          {title}
          {canManage ? (
            <Button
              variant="secondary"
              onClick={() => {
                addMember.reset();
                setAddOpen(true);
              }}
            >
              {m.tournaments_org_add_member()}
            </Button>
          ) : null}
        </div>
      )}
      <CardList>
        {data.members.map((member) => (
          <li
            key={member.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium">{memberName(member.name)}</span>
              {isOwner ? (
                <SimpleSelect
                  items={allRoleItems}
                  value={member.role}
                  disabled={updateMemberRole.isPending}
                  onChange={(value) => {
                    if (
                      (value === "owner" || value === "manager" || value === "judge") &&
                      value !== member.role
                    ) {
                      void runReportedMutation(() =>
                        updateMemberRole.mutateAsync({
                          id,
                          userId: member.userId,
                          role: value,
                        }),
                      );
                    }
                  }}
                  label={m.tournaments_org_role_for({
                    name: memberName(member.name),
                  })}
                  size="sm"
                />
              ) : (
                <Badge variant="outline">{organizationRoleLabels()[member.role]}</Badge>
              )}
            </span>
            {canManage ? (
              <Button
                size="sm"
                variant="ghost-destructive"
                disabled={removeMember.isPending}
                onClick={() =>
                  setMemberToRemove({
                    userId: member.userId,
                    name: memberName(member.name),
                  })
                }
              >
                {m.tournaments_org_remove()}
              </Button>
            ) : null}
          </li>
        ))}
      </CardList>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogForm onSubmit={() => void handleAddMember()}>
            <DialogHeader>
              <DialogTitle>{m.tournaments_org_add_member()}</DialogTitle>
              <DialogDescription>{addDescription}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="org-member">{m.tournaments_org_email_label()}</FieldLabel>
                <Input
                  id="org-member"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="member@example.com"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="org-member-role">{m.tournaments_org_role_label()}</FieldLabel>
                <SimpleSelect
                  id="org-member-role"
                  items={roleItems}
                  value={role}
                  onChange={(value) => setRole(value as OrganizationRole)}
                  label={m.tournaments_org_role_label()}
                  placeholder={m.tournaments_org_choose_role()}
                  className="w-full"
                />
              </Field>
              <SaveError error={addMember.error} />
            </div>
            <DialogFooter>
              <DialogCancel />
              <Button type="submit" disabled={!email.trim()} pending={addMember.isPending}>
                {m.tournaments_org_add()}
              </Button>
            </DialogFooter>
          </DialogForm>
        </DialogContent>
      </Dialog>

      <ConfirmActionDialog
        open={memberToRemove !== null}
        onOpenChange={(open) => {
          if (!open) {
            setMemberToRemove(null);
          }
        }}
        title={m.tournaments_org_remove_member_title()}
        description={memberToRemove ? removeDescription(memberToRemove.name) : ""}
        confirmLabel={m.tournaments_org_remove()}
        isPending={removeMember.isPending}
        onConfirm={() => void handleRemoveMember()}
      />
    </>
  );
}

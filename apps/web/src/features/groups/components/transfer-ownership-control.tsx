import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";
import { CrownIcon } from "lucide-react";
import { useState } from "react";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { useTransferFriendGroupOwnership } from "@/features/groups/hooks/use-friend-group-mutations";
import { useRequiredUserId } from "@/hooks/use-session";
import { memberName } from "@/lib/member-name";
import { m } from "@/paraglide/messages.js";

export function TransferOwnershipControl({
  data,
  slug,
}: {
  data: FriendGroupDetailResponse;
  slug: string;
}) {
  const viewerId = useRequiredUserId();
  const isStoreRun = data.store !== null;
  const title = isStoreRun ? m.groups_hand_back_title() : m.groups_transfer_title();
  const transfer = useTransferFriendGroupOwnership();
  const [targetId, setTargetId] = useState<string | null>(null);

  const candidates = data.members.filter((member) => member.userId !== viewerId);
  if (candidates.length === 0) {
    return null;
  }
  const items = candidates.map((member) => ({
    value: member.userId,
    label: memberName(member.userName),
  }));
  const target = candidates.find((member) => member.userId === targetId);

  async function handleTransfer() {
    if (target) {
      await transfer.mutateAsync({ slug, userId: target.userId });
    }
  }

  return (
    <FieldSet>
      <FieldLegend variant="label" className="flex items-center gap-2">
        <CrownIcon className="size-4" />
        {title}
      </FieldLegend>
      <FieldDescription>
        {isStoreRun ? m.groups_hand_back_description() : m.groups_transfer_description()}
      </FieldDescription>
      <div className="flex flex-wrap items-center gap-2">
        <SimpleSelect
          items={items}
          value={targetId}
          onChange={setTargetId}
          label={m.groups_transfer_select_aria()}
          placeholder={m.groups_transfer_placeholder()}
          className="w-56"
        />
        <ConfirmActionButton
          trigger={<Button variant="outline" />}
          disabled={target === undefined}
          onConfirm={handleTransfer}
          title={m.groups_transfer_confirm_title({
            member: memberName(target?.userName),
          })}
          description={
            isStoreRun
              ? m.groups_hand_back_confirm_description()
              : m.groups_transfer_confirm_description()
          }
          confirmLabel={m.groups_transfer_button()}
        >
          {title}
        </ConfirmActionButton>
      </div>
    </FieldSet>
  );
}

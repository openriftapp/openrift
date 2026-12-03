import type { TierListResponse } from "@openrift/shared/types/api/tier-list";
import { useState } from "react";

import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { useUpdateTierList } from "@/features/stage/hooks/use-tier-lists";
import { m } from "@/paraglide/messages.js";

interface TierListDetailsDialogProps {
  tierList: TierListResponse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TierListDetailsDialog({
  tierList,
  open,
  onOpenChange,
}: TierListDetailsDialogProps) {
  // The form remounts on each open, so it starts from what is saved.
  const [session, setSession] = useState({ open, id: 0 });
  if (session.open !== open) {
    setSession({ open, id: open ? session.id + 1 : session.id });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <TierListDetailsForm key={session.id} tierList={tierList} onOpenChange={onOpenChange} />
      </DialogContent>
    </Dialog>
  );
}

function TierListDetailsForm({
  tierList,
  onOpenChange,
}: Pick<TierListDetailsDialogProps, "tierList" | "onOpenChange">) {
  const [title, setTitle] = useState(tierList.title);
  const [description, setDescription] = useState(tierList.description ?? "");
  const updateTierList = useUpdateTierList();

  const trimmedTitle = title.trim();

  const handleSave = () => {
    if (trimmedTitle === "") {
      return;
    }
    updateTierList.mutate(
      { id: tierList.id, title: trimmedTitle, description },
      {
        onSuccess: () => onOpenChange(false),
        // No toast: the global mutation error handler owns the failure message.
      },
    );
  };

  return (
    <DialogForm onSubmit={handleSave}>
      <DialogHeader>
        <DialogTitle>{m.tier_lists_details_title()}</DialogTitle>
        <DialogDescription>{m.tier_lists_details_description()}</DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor="tier-list-title">{m.tier_lists_field_title()}</FieldLabel>
        <Input
          id="tier-list-title"
          value={title}
          maxLength={120}
          placeholder={m.tier_lists_field_title_placeholder()}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="tier-list-description">{m.tier_lists_field_description()}</FieldLabel>
        <Textarea
          id="tier-list-description"
          value={description}
          maxLength={2000}
          rows={3}
          placeholder={m.tier_lists_field_description_placeholder()}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={trimmedTitle === ""} pending={updateTierList.isPending}>
          {m.common_save()}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}

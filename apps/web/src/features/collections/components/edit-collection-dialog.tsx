import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useSetCollectionDeckbuilding,
  useUpdateCollection,
} from "@/features/collections/hooks/use-collections";
import { m } from "@/paraglide/messages.js";

interface EditCollectionDialogProps {
  collectionId: string;
  currentName: string;
  isInbox: boolean;
  availableForDeckbuilding: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCollectionDialog({
  collectionId,
  currentName,
  isInbox,
  availableForDeckbuilding,
  open,
  onOpenChange,
}: EditCollectionDialogProps) {
  const [name, setName] = useState(currentName);
  const [deckbuildingAvailable, setDeckbuildingAvailable] = useState(availableForDeckbuilding);
  const updateCollection = useUpdateCollection();
  const setDeckbuilding = useSetCollectionDeckbuilding();

  // BaseUI's Dialog only fires onOpenChange for user-initiated changes, not
  // when the parent toggles the controlled `open` prop, so seed on both.
  const [seed, setSeed] = useState({ open, currentName, availableForDeckbuilding });
  if (
    seed.open !== open ||
    seed.currentName !== currentName ||
    seed.availableForDeckbuilding !== availableForDeckbuilding
  ) {
    setSeed({ open, currentName, availableForDeckbuilding });
    if (open) {
      setName(currentName);
      setDeckbuildingAvailable(availableForDeckbuilding);
    }
  }

  const isPending = updateCollection.isPending || setDeckbuilding.isPending;

  const handleSubmit = async () => {
    const trimmed = name.trim();
    const nameChanged = trimmed.length > 0 && trimmed !== currentName;
    const deckbuildingChanged = deckbuildingAvailable !== availableForDeckbuilding;

    if (!nameChanged && !deckbuildingChanged) {
      onOpenChange(false);
      return;
    }

    const pending: Promise<unknown>[] = [];
    if (nameChanged) {
      pending.push(updateCollection.mutateAsync({ id: collectionId, name: trimmed }));
    }
    if (deckbuildingChanged) {
      pending.push(
        setDeckbuilding.mutateAsync({ id: collectionId, available: deckbuildingAvailable }),
      );
    }
    await Promise.allSettled(pending);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogForm onSubmit={() => void handleSubmit()}>
          <DialogHeader>
            <DialogTitle>{m.collections_dialog_edit_title()}</DialogTitle>
            <DialogDescription>{m.collections_dialog_edit_description()}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="collection-name">{m.common_name()}</FieldLabel>
              <Input
                id="collection-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                disabled={isInbox}
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- intentional: dialog input should grab focus
                autoFocus
              />
              {isInbox && (
                <FieldDescription>{m.collections_dialog_edit_inbox_note()}</FieldDescription>
              )}
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id="collection-deckbuilding"
                checked={deckbuildingAvailable}
                onCheckedChange={(checked) => setDeckbuildingAvailable(checked === true)}
              />
              <FieldContent>
                <FieldLabel htmlFor="collection-deckbuilding">
                  {m.collections_dialog_edit_deckbuilding_label()}
                </FieldLabel>
                <FieldDescription>{m.collections_dialog_edit_deckbuilding_hint()}</FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogCancel disabled={isPending} />
            <Button pending={isPending} type="submit" disabled={!name.trim() || isPending}>
              {m.common_save()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

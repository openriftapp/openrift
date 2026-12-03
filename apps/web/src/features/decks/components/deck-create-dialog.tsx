import { Link, useNavigate } from "@tanstack/react-router";
import { CircleHelpIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { DeckFormDialog, DeckFormFooter } from "@/features/decks/components/deck-form-dialog";
import type { DeckFormControls } from "@/features/decks/components/deck-form-dialog";
import { useCreateDeck } from "@/features/decks/hooks/use-decks";
import { createLocalDeck } from "@/features/decks/lib/local-decks-collection";
import { useDeckFormatList } from "@/hooks/use-enums";
import { useUserId } from "@/hooks/use-session";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

import { LocalDeckSaveNote } from "./local-save-hint";

function DeckCreateForm({ onClose, onSavingChange }: DeckFormControls) {
  const navigate = useNavigate();
  const userId = useUserId();
  const createDeck = useCreateDeck({ inlineError: true });
  const { formats } = useDeckFormatList();
  const [name, setName] = useState<string>(m.decks_list_new_deck_default_name());
  const [format, setFormat] = useState<string>(formats[0]?.slug ?? "");

  const handleCreate = async () => {
    if (!userId) {
      const localId = createLocalDeck(format, name);
      void navigate({ to: "/decks/$deckId", params: { deckId: localId } });
      onClose();
      return;
    }
    let createdId: string | undefined;
    onSavingChange(true);
    const ok = await runReportedMutation(async () => {
      const created = await createDeck.mutateAsync({ name, format });
      createdId = created.id;
    });
    onSavingChange(false);
    if (ok && createdId) {
      void navigate({ to: "/decks/$deckId", params: { deckId: createdId } });
      onClose();
    }
  };

  return (
    <DialogForm onSubmit={() => void handleCreate()}>
      <DialogHeader>
        <DialogTitle>{m.decks_list_new_deck_title()}</DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-4 py-2">
        <Field>
          <FieldLabel htmlFor="deck-name">{m.common_name()}</FieldLabel>
          <Input
            id="deck-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- dialog input should auto-focus for quick interaction
            autoFocus
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="deck-format">{m.decks_list_format_label()}</FieldLabel>
          <SimpleSelect
            id="deck-format"
            items={formats.map((entry) => ({ value: entry.slug, label: entry.label }))}
            value={format}
            onChange={setFormat}
            className="w-full"
          />
        </Field>
        <Link
          to="/help/$slug"
          params={{ slug: "deck-building" }}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5"
        >
          <CircleHelpIcon className="size-3.5" />
          {m.decks_list_new_to_deck_building()}
        </Link>
        {!userId && <LocalDeckSaveNote />}
      </div>
      {createDeck.isError && (
        <FieldError>{errorText(createDeck.error, m.decks_dialog_details_save_failed())}</FieldError>
      )}
      <DeckFormFooter pending={createDeck.isPending}>
        <Button type="submit" disabled={!name.trim()} pending={createDeck.isPending}>
          {m.common_create()}
        </Button>
      </DeckFormFooter>
    </DialogForm>
  );
}

export function DeckCreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <DeckFormDialog open={open} onOpenChange={onOpenChange}>
      {(controls) => <DeckCreateForm {...controls} />}
    </DeckFormDialog>
  );
}

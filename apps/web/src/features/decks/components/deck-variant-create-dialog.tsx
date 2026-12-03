import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { DeckFormDialog, DeckFormFooter } from "@/features/decks/components/deck-form-dialog";
import { useCreateDeckVariant } from "@/features/decks/hooks/use-decks";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

interface DeckVariantCreateDialogProps {
  deckId: string;
  deckName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function defaultVariantName(deckName: string): string {
  return m.decks_dialog_variant_default_name({ name: deckName });
}

export function DeckVariantCreateForm({
  deckId,
  deckName,
  layout,
  sources,
  onCancel,
  onCreated,
  onSavingChange,
}: {
  deckId: string;
  deckName: string;
  layout: "dialog" | "inline";
  sources?: { value: string; label: string }[];
  onCancel: () => void;
  onCreated: () => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const [sourceId, setSourceId] = useState(deckId);
  const [draft, setDraft] = useState(() => defaultVariantName(deckName));
  const createVariant = useCreateDeckVariant({ inlineError: true });
  const navigate = useNavigate();
  const inputId = `deck-variant-name-${layout}`;
  const showSources = sources !== undefined && sources.length > 1;
  const sourceName = sources?.find((item) => item.value === sourceId)?.label ?? deckName;

  const handleSourceChange = (value: string | null) => {
    const nextId = value ?? deckId;
    const next = sources?.find((item) => item.value === nextId);
    setSourceId(nextId);
    if (next && draft === defaultVariantName(sourceName)) {
      setDraft(defaultVariantName(next.label));
    }
  };

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (trimmed.length === 0 || createVariant.isPending) {
      return;
    }
    let createdId: string | undefined;
    onSavingChange?.(true);
    const ok = await runReportedMutation(async () => {
      const created = await createVariant.mutateAsync({ deckId: sourceId, name: trimmed });
      createdId = created.id;
    });
    onSavingChange?.(false);
    if (ok && createdId) {
      onCreated();
      void navigate({ to: "/decks/$deckId", params: { deckId: createdId } });
    }
  };

  const fields = (
    <FieldGroup className="min-w-0">
      {showSources && (
        <Field className="min-w-0">
          <FieldLabel htmlFor={`deck-variant-source-${layout}`}>
            {m.decks_dialog_variant_source_label()}
          </FieldLabel>
          <SimpleSelect
            id={`deck-variant-source-${layout}`}
            items={sources}
            value={sourceId}
            onChange={handleSourceChange}
            className="w-full"
          />
        </Field>
      )}
      <Field className="min-w-0">
        <FieldLabel htmlFor={inputId}>{m.common_name()}</FieldLabel>
        <Input
          id={inputId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={200}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- intentional: the form only appears on demand, so it should grab focus
          autoFocus
        />
      </Field>
      {createVariant.isError && (
        <FieldError>
          {errorText(createVariant.error, m.decks_dialog_details_save_failed())}
        </FieldError>
      )}
    </FieldGroup>
  );
  const submit = (
    <Button type="submit" disabled={draft.trim().length === 0} pending={createVariant.isPending}>
      {m.decks_dialog_variant_create_submit()}
    </Button>
  );

  if (layout === "dialog") {
    return (
      <DialogForm onSubmit={() => void handleSubmit()}>
        <DialogHeader>
          <DialogTitle>{m.decks_dialog_variant_create_title()}</DialogTitle>
          <DialogDescription>{m.decks_dialog_variant_create_description()}</DialogDescription>
        </DialogHeader>
        {fields}
        <DeckFormFooter pending={createVariant.isPending}>{submit}</DeckFormFooter>
      </DialogForm>
    );
  }

  return (
    <form
      className="bg-muted flex min-w-0 flex-col gap-3 rounded-md p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{m.decks_dialog_variant_create_title()}</span>
        <span className="text-muted-foreground text-sm">
          {m.decks_dialog_variant_create_description()}
        </span>
      </div>
      {fields}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={createVariant.isPending}>
          {m.common_cancel()}
        </Button>
        {submit}
      </div>
    </form>
  );
}

export function DeckVariantCreateDialog({
  deckId,
  deckName,
  open,
  onOpenChange,
}: DeckVariantCreateDialogProps) {
  return (
    <DeckFormDialog open={open} onOpenChange={onOpenChange}>
      {({ onClose, onSavingChange }) => (
        <DeckVariantCreateForm
          deckId={deckId}
          deckName={deckName}
          layout="dialog"
          onCancel={onClose}
          onCreated={onClose}
          onSavingChange={onSavingChange}
        />
      )}
    </DeckFormDialog>
  );
}

import type {
  PendingCardSubmissionResponse,
  PendingSubmissionUpdate,
} from "@openrift/shared/contracts/card-submissions";
import { pendingSubmissionUpdateSchema } from "@openrift/shared/contracts/card-submissions";
import type { SubmitEvent } from "react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PhotoField } from "@/features/contribute/components/photo-field";
import type {
  SubmissionField,
  SubmittedCard,
  SubmittedSide,
} from "@/features/contribute/lib/pending-submission-fields";
import {
  submittedCardFields,
  submittedPrintingFields,
} from "@/features/contribute/lib/pending-submission-fields";
import type { PhotoDraft } from "@/features/contribute/lib/submission-image-edit";
import { EMPTY_PHOTO_DRAFT, photoFromDraft } from "@/features/contribute/lib/submission-image-edit";
import { m } from "@/paraglide/messages.js";

type PhotoChange = NonNullable<PendingSubmissionUpdate["sides"][number]["photo"]>;

function asText(value: SubmissionField[2]) {
  return Array.isArray(value) ? value.join(", ") : String(value ?? "");
}

function readChange(
  form: FormData,
  prefix: string,
  [key, , value, kind]: SubmissionField,
): [string, SubmissionField[2]][] {
  const name = `${prefix}.${key}`;
  if (kind === "flag") {
    const checked = form.has(name);
    return checked === Boolean(value) ? [] : [[key, checked]];
  }
  const next = form.get(name);
  if (typeof next !== "string" || next === asText(value)) {
    return [];
  }
  const trimmed = next.trim();
  if (kind === "list") {
    return [
      [
        key,
        trimmed
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean),
      ],
    ];
  }
  if (kind === "number") {
    return [[key, trimmed === "" ? null : Number(trimmed)]];
  }
  return [[key, trimmed || null]];
}

function readChanges(form: FormData, prefix: string, fields: SubmissionField[]) {
  return Object.fromEntries(fields.flatMap((field) => readChange(form, prefix, field)));
}

function FieldInputs({ fields, prefix }: { fields: SubmissionField[]; prefix: string }) {
  const sectionId = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([key, label, value, kind]) => {
        const name = `${prefix}.${key}`;
        const id = `${sectionId}-${key}`;
        return (
          <Field key={name} className={kind === "text" ? "sm:col-span-2" : undefined}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            {kind === "flag" ? (
              <input
                id={id}
                name={name}
                type="checkbox"
                className="size-4 self-start"
                defaultChecked={Boolean(value)}
              />
            ) : kind === "text" ? (
              <Textarea id={id} name={name} defaultValue={asText(value)} />
            ) : (
              <Input
                id={id}
                name={name}
                defaultValue={asText(value)}
                type={kind === "number" ? "number" : "text"}
                required={kind === "required"}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}

function SideEditor({
  side,
  card,
  onPhoto,
}: {
  side: SubmittedSide;
  card?: SubmittedCard;
  onPhoto: (photo: PhotoChange | undefined) => void;
}) {
  const [draft, setDraft] = useState<PhotoDraft>(EMPTY_PHOTO_DRAFT);

  return (
    <div className="grid gap-3">
      {side.linkedFace ? (
        <p className="text-sm">{side.publicCode ?? side.shortCode}</p>
      ) : (
        <>
          {card ? (
            <FieldInputs fields={submittedCardFields(card)} prefix={`card.${side.id}`} />
          ) : null}
          <FieldInputs fields={submittedPrintingFields(side)} prefix={`printing.${side.id}`} />
        </>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          {m.contribute_submissions_edit_photo()}
        </summary>
        <div className="grid gap-3 pt-3">
          <PhotoField
            draft={draft}
            existingSubmission
            onChange={(next) => {
              setDraft(next);
              const photo = photoFromDraft(next);
              onPhoto(photo ? { url: photo.url, edit: photo.edit ?? undefined } : undefined);
            }}
          />
        </div>
      </details>
    </div>
  );
}

export function EditPendingSubmission({
  id,
  note,
  data,
  busy,
  onCancel,
  onSave,
}: {
  id: string;
  note: string | null;
  data: PendingCardSubmissionResponse;
  busy: boolean;
  onCancel: () => void;
  onSave: (input: PendingSubmissionUpdate) => void;
}) {
  const [photos, setPhotos] = useState<Record<string, PhotoChange | undefined>>({});
  const [error, setError] = useState<string>();
  const cardFields = submittedCardFields(data.card);
  const noteId = useId();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const sides = data.printings.flatMap(({ otherSide, ...side }) => [
      { side, card: undefined },
      ...(otherSide ? [{ side: otherSide, card: otherSide.card }] : []),
    ]);
    const noteValue = form.get("note");
    const result = pendingSubmissionUpdateSchema.safeParse({
      id,
      revision: data.revision,
      note: (typeof noteValue === "string" && noteValue.trim()) || null,
      card: readChanges(form, "card", cardFields),
      sides: sides.flatMap(({ side, card }) => {
        const printing = side.linkedFace
          ? undefined
          : readChanges(form, `printing.${side.id}`, submittedPrintingFields(side));
        const otherCard =
          card && !side.linkedFace
            ? readChanges(form, `card.${side.id}`, submittedCardFields(card))
            : undefined;
        const photo = photos[side.id];
        if (
          Object.keys(printing ?? {}).length === 0 &&
          Object.keys(otherCard ?? {}).length === 0 &&
          photo === undefined
        ) {
          return [];
        }
        return [{ id: side.id, card: otherCard, printing, photo }];
      }),
    });
    if (!result.success) {
      setError(m.contribute_submissions_edit_invalid());
      return;
    }
    setError(undefined);
    onSave(result.data);
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <fieldset disabled={busy} className="grid gap-5">
        <FieldInputs fields={cardFields} prefix="card" />
        <Field>
          <FieldLabel htmlFor={noteId}>{m.contribute_field_note()}</FieldLabel>
          <Textarea id={noteId} name="note" defaultValue={note ?? ""} maxLength={2000} />
        </Field>
        {data.printings.map((printing) => (
          <fieldset key={printing.id} className="grid gap-4 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              {printing.publicCode ?? printing.shortCode}
            </legend>
            <SideEditor
              side={printing}
              onPhoto={(photo) => setPhotos((prev) => ({ ...prev, [printing.id]: photo }))}
            />
            {printing.otherSide ? (
              <div className="grid gap-3 border-t pt-3">
                <h4 className="text-sm font-medium">{m.contribute_wizard_step_other_side()}</h4>
                <SideEditor
                  side={printing.otherSide}
                  card={printing.otherSide.card}
                  onPhoto={(photo) => {
                    const side = printing.otherSide;
                    if (side) {
                      setPhotos((prev) => ({ ...prev, [side.id]: photo }));
                    }
                  }}
                />
              </div>
            ) : null}
          </fieldset>
        ))}
      </fieldset>
      {error ? <FieldError>{error}</FieldError> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {m.common_save()}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          {m.common_cancel()}
        </Button>
      </div>
    </form>
  );
}

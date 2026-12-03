import type { ReactNode } from "react";

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { m } from "@/paraglide/messages.js";

export function GroupDetailsFields({
  idPrefix,
  name,
  onNameChange,
  nameError,
  namePlaceholder,
  slug,
  onSlugChange,
  slugLabel,
  slugError,
  slugHint,
  slugPlaceholder,
  description,
  onDescriptionChange,
  descriptionLabel,
}: {
  idPrefix: string;
  name: string;
  onNameChange: (value: string) => void;
  nameError?: string | null;
  namePlaceholder?: string;
  slug: string;
  onSlugChange: (value: string) => void;
  slugLabel: string;
  slugError?: string | null;
  slugHint?: ReactNode;
  slugPlaceholder?: string;
  description: string;
  onDescriptionChange: (value: string) => void;
  descriptionLabel: string;
}) {
  return (
    <>
      <Field data-invalid={Boolean(nameError)}>
        <FieldLabel htmlFor={`${idPrefix}-name`}>{m.common_name()}</FieldLabel>
        <Input
          id={`${idPrefix}-name`}
          value={name}
          onChange={(event) => onNameChange(event.target.value)}
          maxLength={60}
          placeholder={namePlaceholder}
          aria-invalid={Boolean(nameError)}
        />
        {nameError ? <FieldError>{nameError}</FieldError> : null}
      </Field>
      <Field data-invalid={Boolean(slugError)}>
        <FieldLabel htmlFor={`${idPrefix}-slug`}>{slugLabel}</FieldLabel>
        <Input
          id={`${idPrefix}-slug`}
          value={slug}
          onChange={(event) => onSlugChange(event.target.value.toLowerCase())}
          maxLength={30}
          placeholder={slugPlaceholder}
          aria-invalid={Boolean(slugError)}
        />
        {slugError ? <FieldError>{slugError}</FieldError> : slugHint}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-desc`}>{descriptionLabel}</FieldLabel>
        <Textarea
          id={`${idPrefix}-desc`}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          maxLength={500}
          rows={3}
        />
        <FieldDescription>{m.groups_markdown_hint()}</FieldDescription>
      </Field>
    </>
  );
}

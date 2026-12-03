import type { ErrataAnnouncement } from "@openrift/shared/contracts/errata";
import { formatDay } from "@openrift/shared/format-date";

import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Textarea } from "@/components/ui/textarea";
import { InlineEditorForm } from "@/features/admin/components/inline-list-section";
import { LanguageSelect } from "@/features/admin/components/language-select";
import type { ErrataDraft } from "@/features/admin/lib/errata-draft";
import { isErrataDraftComplete } from "@/features/admin/lib/errata-draft";

const UNANNOUNCED = "unannounced";

export function ErrataEditor({
  draft,
  announcements,
  languages,
  isPending,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: ErrataDraft;
  announcements: ErrataAnnouncement[];
  languages: { code: string; name: string }[];
  isPending: boolean;
  submitLabel: string;
  onChange: (next: Partial<ErrataDraft>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const announcementItems = [
    { value: UNANNOUNCED, label: "None (unannounced change)" },
    ...announcements.map((announcement) => ({
      value: announcement.id,
      label: `${announcement.name} (${formatDay(announcement.publishedOn)})`,
    })),
  ];

  return (
    <InlineEditorForm
      submitLabel={submitLabel}
      canSubmit={isErrataDraftComplete(draft)}
      isPending={isPending}
      onSubmit={onSubmit}
      onCancel={onCancel}
      className="space-y-3"
    >
      <Field className="sm:w-48">
        <FieldLabel htmlFor="errata-language">Language</FieldLabel>
        <LanguageSelect
          id="errata-language"
          languages={languages}
          value={draft.language}
          onChange={(language) => onChange({ language })}
          disabled={languages.length < 2}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="errata-rules">Corrected rules text</FieldLabel>
          <Textarea
            id="errata-rules"
            className="min-h-16"
            placeholder="Leave empty if only the effect text was corrected"
            value={draft.correctedRulesText}
            onChange={(event) => onChange({ correctedRulesText: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="errata-effect">Corrected effect text</FieldLabel>
          <Textarea
            id="errata-effect"
            className="min-h-16"
            placeholder="Leave empty if only the rules text was corrected"
            value={draft.correctedEffectText}
            onChange={(event) => onChange({ correctedEffectText: event.target.value })}
          />
        </Field>
      </div>

      <Field className="sm:w-96">
        <FieldLabel htmlFor="errata-announcement">Announcement</FieldLabel>
        <SimpleSelect
          id="errata-announcement"
          items={announcementItems}
          value={draft.announcementId === "" ? UNANNOUNCED : draft.announcementId}
          onChange={(next) => onChange({ announcementId: next === UNANNOUNCED ? "" : next })}
        />
      </Field>

      {draft.announcementId === "" && (
        <div className="flex flex-wrap items-end gap-2">
          <Field className="min-w-40 flex-1">
            <FieldLabel htmlFor="errata-source">Where it was seen (required)</FieldLabel>
            <Input
              id="errata-source"
              placeholder="e.g. Riot card gallery"
              value={draft.source}
              onChange={(event) => onChange({ source: event.target.value })}
            />
          </Field>
          <Field className="min-w-40 flex-1">
            <FieldLabel htmlFor="errata-source-url">Source link</FieldLabel>
            <Input
              id="errata-source-url"
              placeholder="https://…"
              value={draft.sourceUrl}
              onChange={(event) => onChange({ sourceUrl: event.target.value })}
            />
          </Field>
          <Field className="w-44">
            <FieldLabel htmlFor="errata-first-seen">First seen</FieldLabel>
            <DatePicker
              id="errata-first-seen"
              value={draft.effectiveDate || null}
              onValueChange={(effectiveDate) => onChange({ effectiveDate })}
              onClear={() => onChange({ effectiveDate: "" })}
            />
          </Field>
        </div>
      )}
    </InlineEditorForm>
  );
}

import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Textarea } from "@/components/ui/textarea";

/**
 * Shared by the card pipeline and meta archive resolution dialogs. Renders
 * only the reason/note inputs; each caller derives and stamps its own status.
 */
export function SubmissionMessageFields<TReason extends string>({
  idPrefix,
  reasonOrder,
  reasonLabels,
  reasonSentences,
  reason,
  onReasonChange,
  note,
  onNoteChange,
  allowNoReason = false,
  noReasonLabel = "No canned reason",
  notePlaceholder = "Replaces the sentence above when filled in.",
  disabled = false,
}: {
  idPrefix: string;
  reasonOrder: readonly TReason[];
  reasonLabels: Record<TReason, string>;
  reasonSentences: Record<TReason, string>;
  reason: TReason | null;
  onReasonChange: (reason: TReason | null) => void;
  note: string;
  onNoteChange: (note: string) => void;
  allowNoReason?: boolean;
  noReasonLabel?: string;
  notePlaceholder?: string;
  disabled?: boolean;
}) {
  const NO_REASON = "__none__";
  const reasonItems = reasonOrder.map((option) => ({
    value: option,
    label: reasonLabels[option],
  }));
  const items = allowNoReason
    ? [{ value: NO_REASON, label: noReasonLabel }, ...reasonItems]
    : reasonItems;
  const preview = reason === null ? null : reasonSentences[reason];

  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-reason`}>Reason</FieldLabel>
        <SimpleSelect
          id={`${idPrefix}-reason`}
          items={items}
          value={reason ?? (allowNoReason ? NO_REASON : null)}
          disabled={disabled}
          onChange={(next) => onReasonChange(next === NO_REASON ? null : (next as TReason))}
          label="Reason"
          className="w-full"
        />
        {preview !== null && <FieldDescription>They will read: {preview}</FieldDescription>}
      </Field>

      <Field>
        <FieldLabel htmlFor={`${idPrefix}-note`}>Your own words (optional)</FieldLabel>
        <Textarea
          id={`${idPrefix}-note`}
          value={note}
          maxLength={2000}
          rows={3}
          disabled={disabled}
          placeholder={notePlaceholder}
          onChange={(event) => onNoteChange(event.target.value)}
        />
      </Field>
    </>
  );
}

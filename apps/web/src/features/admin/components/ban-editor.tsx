import { GLOBAL_CIRCUIT } from "@openrift/shared/types/api/preferences";

import { Badge } from "@/components/ui/badge";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/simple-select";
import { InlineEditorForm } from "@/features/admin/components/inline-list-section";
import type { BanDraft } from "@/features/admin/lib/ban-draft";
import { isBanDraftComplete } from "@/features/admin/lib/ban-draft";
import { useCircuitList } from "@/hooks/use-enums";

export function BanEditor({
  draft,
  formats,
  lockedFormatName,
  isPending,
  submitLabel,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: BanDraft;
  formats: readonly { id: string; name: string }[];
  lockedFormatName: string | null;
  isPending: boolean;
  submitLabel: string;
  onChange: (next: Partial<BanDraft>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const circuits = useCircuitList();
  const options = formats.map((format) => ({ value: format.id, label: format.name }));
  const circuitOptions = [
    { value: GLOBAL_CIRCUIT, label: "Global" },
    ...circuits.map((circuit) => ({ value: circuit.slug, label: circuit.label })),
  ];
  const circuitLabel =
    circuits.find((circuit) => circuit.slug === draft.circuit)?.label ?? "Global";
  return (
    <InlineEditorForm
      submitLabel={submitLabel}
      canSubmit={isBanDraftComplete(draft)}
      isPending={isPending}
      onSubmit={onSubmit}
      onCancel={onCancel}
      className="flex flex-wrap items-end gap-2"
    >
      {lockedFormatName === null ? (
        <>
          <Field className="w-52">
            <FieldLabel htmlFor="ban-region">Region</FieldLabel>
            <SimpleSelect
              id="ban-region"
              items={circuitOptions}
              value={draft.circuit ?? GLOBAL_CIRCUIT}
              onChange={(value) => onChange({ circuit: value === GLOBAL_CIRCUIT ? null : value })}
              label="Region"
            />
          </Field>
          <Field className="w-40">
            <FieldLabel htmlFor="ban-format">Format</FieldLabel>
            <SimpleSelect
              id="ban-format"
              items={options}
              value={draft.formatId === "" ? null : draft.formatId}
              onChange={(formatId) => onChange({ formatId })}
              label="Format"
            />
          </Field>
        </>
      ) : (
        <div className="flex gap-1 self-center">
          <Badge variant="destructive">{lockedFormatName}</Badge>
          <Badge variant="outline">{circuitLabel}</Badge>
        </div>
      )}

      <Field className="w-44">
        <FieldLabel htmlFor="ban-banned-from">Banned from</FieldLabel>
        <DatePicker
          id="ban-banned-from"
          value={draft.bannedAt || null}
          onValueChange={(bannedAt) => onChange({ bannedAt })}
          onClear={draft.circuit === null ? undefined : () => onChange({ bannedAt: "" })}
        />
        {draft.circuit !== null && (
          <FieldDescription>Empty while the local date is unknown.</FieldDescription>
        )}
      </Field>

      <Field className="min-w-40 flex-1">
        <FieldLabel htmlFor="ban-reason">Reason (optional)</FieldLabel>
        <Input
          id="ban-reason"
          value={draft.reason}
          placeholder="e.g. Locks the board out of every deck"
          onChange={(event) => onChange({ reason: event.target.value })}
        />
      </Field>
    </InlineEditorForm>
  );
}

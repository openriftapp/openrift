import { GLOBAL_CIRCUIT } from "@openrift/shared/types/api/preferences";
import type {
  TournamentDeckSubmission,
  TournamentListLockMode,
} from "@openrift/shared/types/api/tournament";
import type { ReactNode } from "react";
import { useId } from "react";

import { DateTimeField } from "@/components/ui/date-time-field";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { SwitchField } from "@/features/tournaments/components/settings/switch-field";
import { deckSubmissionItems } from "@/features/tournaments/lib/tournament-display";
import { useCircuitList, useDeckFormatList } from "@/hooks/use-enums";
import { localTimeZoneLabel } from "@/lib/date-time-input";
import { m } from "@/paraglide/messages.js";

export function DeckSubmissionField({
  value,
  disabled = false,
  className,
  onChange,
}: {
  value: TournamentDeckSubmission;
  disabled?: boolean;
  className?: string;
  onChange: (value: TournamentDeckSubmission) => void;
}) {
  const items = deckSubmissionItems();
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.tournaments_settings_deck_submission_label()}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value}
        disabled={disabled}
        onChange={(next) => {
          if (next === "none" || next === "optional" || next === "required") {
            onChange(next);
          }
        }}
        label={m.tournaments_settings_deck_submission_label()}
        placeholder={m.tournaments_settings_deck_submission_label()}
        className={className ?? "w-full"}
      />
    </Field>
  );
}

export function DeckFormatField({
  value,
  disabled = false,
  className,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  className?: string;
  onChange: (value: string) => void;
}) {
  const { formats } = useDeckFormatList();
  const items = formats.map((format) => ({ value: format.slug, label: format.label }));
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.tournaments_settings_deck_format_label()}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value}
        disabled={disabled}
        onChange={onChange}
        label={m.tournaments_settings_deck_format_label()}
        placeholder={m.tournaments_settings_deck_format_label()}
        className={className ?? "w-full"}
      />
      <FieldDescription>{m.tournaments_settings_deck_format_hint()}</FieldDescription>
    </Field>
  );
}

/** The circuit whose ban list and set dates judge the decklists; global when none. */
export function DeckCircuitField({
  value,
  disabled = false,
  className,
  onChange,
}: {
  value: string | null;
  disabled?: boolean;
  className?: string;
  onChange: (value: string | null) => void;
}) {
  const circuits = useCircuitList();
  const items = [
    { value: GLOBAL_CIRCUIT, label: m.tournaments_settings_circuit_global() },
    ...circuits.map((circuit) => ({ value: circuit.slug, label: circuit.label })),
  ];
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.tournaments_settings_circuit_label()}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value ?? GLOBAL_CIRCUIT}
        disabled={disabled}
        onChange={(next) => onChange(next === GLOBAL_CIRCUIT ? null : next)}
        label={m.tournaments_settings_circuit_label()}
        className={className ?? "w-full"}
      />
      <FieldDescription>{m.tournaments_settings_circuit_hint()}</FieldDescription>
    </Field>
  );
}

/** The optional submission deadline on the viewer's clock; `action` sits at the end of the input row. */
export function DeckDeadlineField({
  date,
  time,
  disabled = false,
  error,
  hint,
  action,
  onDateChange,
  onTimeChange,
}: {
  date: string;
  time: string;
  disabled?: boolean;
  error?: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
}) {
  return (
    <Field>
      <div className="flex flex-wrap items-end gap-2">
        <DateTimeField
          label={m.tournaments_settings_deadline_label()}
          date={date}
          time={time}
          timeLabel={m.tournaments_settings_deadline_time_aria()}
          disabled={disabled}
          onDateChange={onDateChange}
          onTimeChange={onTimeChange}
        />
        <span className="text-muted-foreground flex h-8 items-center text-sm">
          {localTimeZoneLabel()}
        </span>
        {action}
      </div>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : hint ? (
        <FieldDescription>{hint}</FieldDescription>
      ) : null}
    </Field>
  );
}

export function AllowDeckEditsField({
  value,
  disabled = false,
  onChange,
}: {
  value: TournamentListLockMode;
  disabled?: boolean;
  onChange: (value: TournamentListLockMode) => void;
}) {
  return (
    <SwitchField
      id="t-allow-edits"
      label={m.tournaments_settings_allow_edits_label()}
      hint={m.tournaments_settings_allow_edits_hint()}
      checked={value === "at_deadline"}
      disabled={disabled}
      onCheckedChange={(checked) => onChange(checked ? "at_deadline" : "on_submit")}
    />
  );
}

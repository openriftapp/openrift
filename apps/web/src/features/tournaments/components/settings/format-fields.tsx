import type { TournamentPlayMode } from "@openrift/shared/types/api/tournament";
import { useId } from "react";

import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import type { TournamentRoundsChoice } from "@/features/tournaments/lib/tournament-display";
import {
  isGroupCutChoice,
  PLAY_MODE_ITEMS,
  roundsChoiceItems,
} from "@/features/tournaments/lib/tournament-display";
import { m } from "@/paraglide/messages.js";

/** A group-cut tournament is 1v1 only. */
export function PlayModeField({
  value,
  groupCut,
  disabled = false,
  onChange,
}: {
  value: TournamentPlayMode;
  groupCut: boolean;
  disabled?: boolean;
  onChange: (value: TournamentPlayMode) => void;
}) {
  const items = groupCut ? PLAY_MODE_ITEMS.filter((item) => item.value === "1v1") : PLAY_MODE_ITEMS;
  const id = useId();
  return (
    <Field className="w-auto">
      <FieldLabel htmlFor={id}>{m.tournaments_settings_play_mode_label()}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value}
        disabled={disabled}
        onChange={(next) => {
          if (next !== value) {
            onChange(next);
          }
        }}
        label={m.tournaments_settings_play_mode_label()}
        placeholder={m.tournaments_settings_play_mode_label()}
        className="w-full"
      />
    </Field>
  );
}

/** 2v2 pairs team Swiss: pods and the group cut don't compose with fixed teams. */
export function RoundsField({
  value,
  teams,
  disabled = false,
  onChange,
}: {
  value: TournamentRoundsChoice;
  teams: boolean;
  disabled?: boolean;
  onChange: (value: TournamentRoundsChoice) => void;
}) {
  const items = roundsChoiceItems().filter(
    (item) => !teams || (item.value !== "pod" && !isGroupCutChoice(item.value)),
  );
  const id = useId();
  return (
    <Field className="w-auto">
      <FieldLabel htmlFor={id}>{m.tournaments_settings_rounds_label()}</FieldLabel>
      <SimpleSelect
        id={id}
        items={items}
        value={value}
        disabled={disabled}
        onChange={(next) => {
          if (next !== value) {
            onChange(next);
          }
        }}
        label={m.tournaments_settings_rounds_label()}
        placeholder={m.tournaments_settings_rounds_label()}
        className="w-full"
      />
    </Field>
  );
}

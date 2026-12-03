import type { CutSize } from "@openrift/shared/pairing/group-cut-types";

import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { SwitchField } from "@/features/tournaments/components/settings/switch-field";
import { cutSizeItems, parseCutSize } from "@/features/tournaments/lib/group-cut-display";
import { m } from "@/paraglide/messages.js";

export interface GroupCutSettings {
  cutSize: CutSize;
  groupsSelfPaced: boolean;
  cutRematchAvoidance: boolean;
  legendTiebreak: boolean;
}

/** The four group-stage options; shared by the create wizard and the settings tab. */
export function GroupCutSettingsFields({
  idPrefix,
  value,
  disabled = false,
  onChange,
}: {
  idPrefix: string;
  value: GroupCutSettings;
  disabled?: boolean;
  onChange: (patch: Partial<GroupCutSettings>) => void;
}) {
  const cutItems = cutSizeItems();
  return (
    <div className="flex flex-col gap-4">
      <Field className="w-40">
        <FieldLabel htmlFor={`${idPrefix}-cut-size`}>{m.tournaments_group_cut_label()}</FieldLabel>
        <SimpleSelect
          id={`${idPrefix}-cut-size`}
          items={cutItems}
          value={String(value.cutSize)}
          disabled={disabled}
          onChange={(next) => {
            const parsed = parseCutSize(next);
            if (parsed !== null) {
              onChange({ cutSize: parsed });
            }
          }}
          label={m.tournaments_group_cut_label()}
          placeholder={m.tournaments_group_cut_label()}
          className="w-full"
        />
      </Field>
      <SwitchField
        id={`${idPrefix}-self-paced`}
        label={m.tournaments_group_self_paced_label()}
        hint={m.tournaments_group_self_paced_hint()}
        checked={value.groupsSelfPaced}
        disabled={disabled}
        onCheckedChange={(checked) => onChange({ groupsSelfPaced: checked })}
      />
      <SwitchField
        id={`${idPrefix}-rematch`}
        label={m.tournaments_group_rematch_label()}
        hint={m.tournaments_group_rematch_hint()}
        checked={value.cutRematchAvoidance}
        disabled={disabled}
        onCheckedChange={(checked) => onChange({ cutRematchAvoidance: checked })}
      />
      <SwitchField
        id={`${idPrefix}-legend-tiebreak`}
        label={m.tournaments_group_legend_tiebreak_label()}
        hint={m.tournaments_group_legend_tiebreak_hint()}
        checked={value.legendTiebreak}
        disabled={disabled}
        onCheckedChange={(checked) => onChange({ legendTiebreak: checked })}
      />
    </div>
  );
}

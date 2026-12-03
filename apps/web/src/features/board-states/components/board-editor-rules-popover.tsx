import type { RuleRefKind } from "@openrift/shared/board-state";
import { useQuery } from "@tanstack/react-query";
import { SettingsIcon } from "lucide-react";
import { useId, useState } from "react";

import { PageTopBarButton } from "@/components/layout/page-top-bar";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Switch } from "@/components/ui/switch";
import { ruleVersionLabels } from "@/features/rules/lib/rule-version-label";
import { ruleVersionsQueryOptions } from "@/features/rules/lib/rules-queries";
import { m } from "@/paraglide/messages.js";

function RulesPinField({
  kind,
  label,
  value,
  onChange,
}: {
  kind: RuleRefKind;
  label: string;
  value: string | null;
  onChange: (version: string | null) => void;
}) {
  const versions = useQuery(ruleVersionsQueryOptions(kind)).data?.versions ?? [];
  const latest = versions.at(-1)?.version ?? null;
  const versionLabels = ruleVersionLabels(versions);
  const id = useId();
  const versionItems = versions.toReversed().map((entry) => ({
    value: entry.version,
    label: versionLabels.get(entry.version) ?? entry.version,
  }));
  return (
    <Field>
      <Field orientation="horizontal">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Switch
          id={id}
          checked={value !== null}
          disabled={latest === null}
          onCheckedChange={(checked) => onChange(checked ? latest : null)}
        />
      </Field>
      {value === null ? null : (
        <SimpleSelect items={versionItems} value={value} onChange={onChange} label={label} />
      )}
    </Field>
  );
}

export function BoardEditorRulesPopover({
  coreRulesVersion,
  tournamentRulesVersion,
  onChange,
}: {
  coreRulesVersion: string | null;
  tournamentRulesVersion: string | null;
  onChange: (pins: {
    coreRulesVersion: string | null;
    tournamentRulesVersion: string | null;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const off = m.board_states_editor_rules_off();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<PageTopBarButton />}>
        <SettingsIcon />
        {m.board_states_editor_settings()}
      </PopoverTrigger>
      <PopoverContent className="flex w-64 flex-col gap-3">
        <PopoverHeader className="gap-0">
          <PopoverTitle className="font-semibold">
            {m.board_states_editor_rules_version()}
          </PopoverTitle>
          <PopoverDescription>
            {m.board_states_editor_rules_summary({
              core: coreRulesVersion ?? off,
              tournament: tournamentRulesVersion ?? off,
            })}
          </PopoverDescription>
        </PopoverHeader>
        <RulesPinField
          kind="core"
          label={m.board_states_editor_core_rules()}
          value={coreRulesVersion}
          onChange={(next) => onChange({ coreRulesVersion: next, tournamentRulesVersion })}
        />
        <RulesPinField
          kind="tournament"
          label={m.board_states_editor_tournament_rules()}
          value={tournamentRulesVersion}
          onChange={(next) => onChange({ coreRulesVersion, tournamentRulesVersion: next })}
        />
      </PopoverContent>
    </Popover>
  );
}

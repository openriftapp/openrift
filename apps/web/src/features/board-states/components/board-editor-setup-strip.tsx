import type { BoardZoneVisibility } from "@openrift/shared/board-state";
import { MAX_BATTLEFIELDS } from "@openrift/shared/board-state";
import { SlidersHorizontalIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useBoardEditorStore } from "@/features/board-states/stores/board-editor-store";
import { m } from "@/paraglide/messages.js";

const ZONE_TOGGLES: { key: keyof BoardZoneVisibility; label: () => string }[] = [
  { key: "legend", label: m.board_states_zone_legend },
  { key: "champion", label: m.board_states_zone_champion },
  { key: "base", label: m.board_states_zone_base },
  { key: "runes", label: m.board_states_zone_runes },
  { key: "hand", label: m.board_states_zone_hand },
  { key: "deck", label: m.board_states_zone_deck },
  { key: "trash", label: m.board_states_zone_trash },
  { key: "banishment", label: m.board_states_zone_banishment },
  { key: "chain", label: m.board_states_chain },
  { key: "score", label: m.board_states_zone_score },
];

function CountGroup({
  label,
  counts,
  value,
  onChange,
}: {
  label: string;
  counts: number[];
  value: number;
  onChange: (count: number) => void;
}) {
  return (
    <Field orientation="horizontal">
      <FieldTitle>{label}</FieldTitle>
      <SegmentedControl
        aria-label={label}
        size="sm"
        options={counts.map((count) => ({ value: String(count), label: count }))}
        value={String(value)}
        onValueChange={(next) => onChange(Number(next))}
      />
    </Field>
  );
}

export function BoardEditorSetupStrip() {
  const playerCount = useBoardEditorStore((state) => state.document.playerCount);
  const battlefieldCount = useBoardEditorStore((state) => state.document.battlefields.length);
  const zones = useBoardEditorStore((state) => state.document.zones);
  const setPlayerCount = useBoardEditorStore((state) => state.setPlayerCount);
  const scoring = useBoardEditorStore((state) => state.document.scoring);
  const setScoring = useBoardEditorStore((state) => state.setScoring);
  const setBattlefieldCount = useBoardEditorStore((state) => state.setBattlefieldCount);
  const setZoneVisible = useBoardEditorStore((state) => state.setZoneVisible);
  const visibleZones = ZONE_TOGGLES.filter((toggle) => zones[toggle.key]).map(
    (toggle) => toggle.key as string,
  );

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          <SlidersHorizontalIcon />
          {m.board_states_editor_table_setup()}
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-80 flex-col gap-4">
          <CountGroup
            label={m.board_states_editor_players()}
            counts={[2, 3, 4]}
            value={playerCount}
            onChange={setPlayerCount}
          />
          {playerCount === 4 && (
            <Field orientation="horizontal">
              <FieldTitle>{m.board_states_editor_scoring()}</FieldTitle>
              <SegmentedControl
                aria-label={m.board_states_editor_scoring()}
                size="sm"
                options={[
                  { value: "players", label: m.board_states_editor_scoring_players() },
                  { value: "teams", label: m.board_states_editor_scoring_teams() },
                ]}
                value={scoring}
                onValueChange={setScoring}
              />
            </Field>
          )}
          <CountGroup
            label={m.board_states_editor_battlefields()}
            counts={Array.from({ length: MAX_BATTLEFIELDS }, (_, index) => index + 1)}
            value={battlefieldCount}
            onChange={setBattlefieldCount}
          />
          <FieldSet>
            <FieldLegend variant="label">{m.board_states_editor_zones()}</FieldLegend>
            <ToggleGroup
              size="sm"
              variant="outline"
              multiple
              value={visibleZones}
              onValueChange={(value) => {
                const next = new Set(value);
                for (const toggle of ZONE_TOGGLES) {
                  const visible = next.has(toggle.key);
                  if (visible !== zones[toggle.key]) {
                    setZoneVisible(toggle.key, visible);
                  }
                }
              }}
              className="flex-wrap"
            >
              {ZONE_TOGGLES.map((toggle) => (
                <ToggleGroupItem key={toggle.key} value={toggle.key}>
                  {toggle.label()}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FieldSet>
        </PopoverContent>
      </Popover>
    </div>
  );
}

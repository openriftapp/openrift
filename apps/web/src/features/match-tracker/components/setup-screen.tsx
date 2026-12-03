import { PlayIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import {
  PageDescription,
  PageTopBar,
  PageTopBarSticky,
  PageTopBarTitle,
} from "@/components/layout/page-top-bar";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Input } from "@/components/ui/input";
import { Pressable } from "@/components/ui/pressable";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LegendGridDialog } from "@/features/match-tracker/components/legend-grid-dialog";
import type { TrackedLegend } from "@/features/match-tracker/lib/match-legends";
import { teamLabels } from "@/features/match-tracker/lib/match-teams";
import type { TeamId } from "@/features/match-tracker/stores/match-tracker-store";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  teamMemberCounts,
  useMatchTrackerStore,
} from "@/features/match-tracker/stores/match-tracker-store";
import { useNumericDraft } from "@/hooks/use-numeric-draft";
import { cn, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const PLAYER_COUNT_OPTIONS = Array.from(
  { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, offset) => MIN_PLAYERS + offset,
);

const TEAM_OPTIONS: TeamId[] = [0, 1];

function TeamToggle({
  playerName,
  team,
  onChange,
}: {
  playerName: string;
  team: TeamId;
  onChange: (team: TeamId) => void;
}) {
  return (
    <SegmentedControl
      className="shrink-0"
      aria-label={playerName}
      options={TEAM_OPTIONS.map((option) => ({
        value: String(option),
        label: option + 1,
        ariaLabel: m.tracker_setup_put_on_team({
          player: playerName,
          team: teamLabels()[option],
        }),
        className: "w-9",
      }))}
      value={String(team)}
      onValueChange={(next) => onChange(Number(next) as TeamId)}
    />
  );
}

function SeatRow({
  playerId,
  index,
  name,
  legend,
  team,
  teamsActive,
  onRename,
  onTeamChange,
}: {
  playerId: string;
  index: number;
  name: string;
  legend: TrackedLegend | null;
  team: TeamId;
  teamsActive: boolean;
  onRename: (name: string) => void;
  onTeamChange: (team: TeamId) => void;
}) {
  const setLegend = useMatchTrackerStore((state) => state.setLegend);
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="flex items-center gap-2">
      <Pressable
        aria-label={
          legend
            ? m.tracker_setup_change_legend({ player: name, legend: legend.name })
            : m.tracker_setup_pick_legend({ player: name })
        }
        onClick={() => setPickerOpen(true)}
        className={cn(
          "aspect-card relative h-14 shrink-0 overflow-hidden rounded-md border",
          legend ? "border-border-accent" : "border-border border-dashed",
        )}
      >
        <ImgWithFallback
          src={legend?.thumbnail ?? undefined}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
          fallback={
            <span className="text-muted-foreground grid size-full place-items-center">
              <PlusIcon className="size-4" />
            </span>
          }
        />
      </Pressable>
      <Input
        value={name}
        aria-label={m.tracker_setup_player_name({ number: index + 1 })}
        onChange={(event) => onRename(event.target.value)}
      />
      {teamsActive && <TeamToggle playerName={name} team={team} onChange={onTeamChange} />}
      <LegendGridDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        playerName={name}
        selectedCardId={legend?.cardId ?? null}
        onSelect={(next) => setLegend(playerId, next)}
      />
    </div>
  );
}

export function SetupScreen() {
  const players = useMatchTrackerStore((state) => state.players);
  const mode = useMatchTrackerStore((state) => state.mode);
  const pointsTarget = useMatchTrackerStore((state) => state.pointsTarget);
  const setPlayerCount = useMatchTrackerStore((state) => state.setPlayerCount);
  const setMode = useMatchTrackerStore((state) => state.setMode);
  const renamePlayer = useMatchTrackerStore((state) => state.renamePlayer);
  const setPlayerTeam = useMatchTrackerStore((state) => state.setPlayerTeam);
  const setPointsTarget = useMatchTrackerStore((state) => state.setPointsTarget);
  const startGame = useMatchTrackerStore((state) => state.startGame);

  const { inputProps: pointsTargetProps, resetDraft: resetPointsTargetDraft } = useNumericDraft({
    display: String(pointsTarget),
    onCommit: (text) => {
      // oxlint-disable-next-line unicorn/prefer-number-coercion -- lenient parse of an input value; Number() would yield NaN on trailing text
      const parsed = Number.parseInt(text, 10);
      if (!Number.isNaN(parsed)) {
        setPointsTarget(parsed);
      }
    },
  });

  const teamsActive = mode === "teams" && players.length === MAX_PLAYERS;
  const [teamOneCount, teamTwoCount] = teamMemberCounts(players);
  const teamsBalanced = teamOneCount === 2 && teamTwoCount === 2;
  const canStart = !teamsActive || teamsBalanced;

  return (
    <>
      <PageTopBarSticky width="capped">
        <PageTopBar>
          <PageTopBarTitle>{m.tracker_setup_title()}</PageTopBarTitle>
        </PageTopBar>
      </PageTopBarSticky>
      <div className={cn(PAGE_WIDTH.capped, "px-safe flex flex-col gap-8 pt-3 pb-6")}>
        <PageDescription>{m.tracker_setup_description()}</PageDescription>

        <FieldSet>
          <FieldLegend variant="label">{m.tracker_setup_players()}</FieldLegend>
          <SegmentedControl
            className="w-full"
            aria-label={m.tracker_setup_players()}
            options={PLAYER_COUNT_OPTIONS.map((count) => ({
              value: String(count),
              label: count,
              className: "flex-1",
            }))}
            value={String(players.length)}
            onValueChange={(next) => setPlayerCount(Number(next))}
          />
        </FieldSet>

        {players.length === MAX_PLAYERS && (
          <FieldSet>
            <FieldLegend variant="label">{m.tracker_setup_format()}</FieldLegend>
            <SegmentedControl
              className="w-full"
              aria-label={m.tracker_setup_format()}
              options={[
                { value: "ffa", label: m.tracker_setup_format_ffa(), className: "flex-1" },
                { value: "teams", label: m.tracker_setup_format_teams(), className: "flex-1" },
              ]}
              value={mode}
              onValueChange={(next) => {
                resetPointsTargetDraft();
                setMode(next);
              }}
            />
          </FieldSet>
        )}

        <FieldSet>
          <FieldLegend variant="label">{m.tracker_setup_seats()}</FieldLegend>
          <div className="flex flex-col gap-2">
            {players.map((player, index) => (
              <SeatRow
                key={player.id}
                playerId={player.id}
                index={index}
                name={player.name}
                legend={player.legend}
                team={player.team}
                teamsActive={teamsActive}
                onRename={(name) => renamePlayer(player.id, name)}
                onTeamChange={(team) => setPlayerTeam(player.id, team)}
              />
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <FieldDescription>{m.tracker_setup_legend_optional()}</FieldDescription>
            {teamsActive && !teamsBalanced && (
              <FieldDescription>{m.tracker_setup_balance_teams()}</FieldDescription>
            )}
          </div>
        </FieldSet>

        <Field>
          <FieldLabel htmlFor="points-target">{m.tracker_setup_points_to_win()}</FieldLabel>
          <div>
            <Input
              id="points-target"
              type="number"
              min={1}
              {...pointsTargetProps}
              className="no-spinner w-24"
            />
          </div>
          <FieldDescription>{m.tracker_setup_points_hint()}</FieldDescription>
        </Field>

        <Button size="lg" className="w-full" disabled={!canStart} onClick={() => startGame()}>
          <PlayIcon className="size-4" />
          {m.tracker_setup_start_game()}
        </Button>
      </div>
    </>
  );
}

import type { CutSize } from "@openrift/shared/pairing/group-cut-types";
import type {
  FinalStandingRow,
  GroupStageView,
  LegendMetaShareView,
  PodReportResponse,
  PodRoundResponse,
  PodStandingRow,
  PodStandingsSnapshot,
} from "@openrift/shared/types/api/pod-tournament";

import { CutBracketCompact } from "@/features/tournaments/components/cut-bracket-compact";
import {
  FinalStandingsCard,
  FinalStandingsPodium,
} from "@/features/tournaments/components/final-standings-card";
import { GroupCutStandings } from "@/features/tournaments/components/group-cut-standings";
import { RegionOverview } from "@/features/tournaments/components/region-overview";
import { StandingsPodium } from "@/features/tournaments/components/standings-podium";
import {
  snapshotRound,
  StandingsRoundPicker,
} from "@/features/tournaments/components/standings-round-picker";
import { StandingsTable } from "@/features/tournaments/components/standings-table";
import { TournamentLegendFinishes } from "@/features/tournaments/components/tournament-legend-finishes";
import {
  useReportStandingsSnapshot,
  useStandingsSnapshot,
} from "@/features/tournaments/hooks/use-tournament-run";
import {
  bestFinishPerLegend,
  latestSnapshotRound,
  legendsByPlayer,
} from "@/features/tournaments/lib/player-run";
import {
  formatPlayerRecord,
  isGroupCutStandings,
  rankedStandings,
  standingsVariant,
} from "@/features/tournaments/lib/standings-display";

function finalRowFinishes(rows: readonly FinalStandingRow[], standings: readonly PodStandingRow[]) {
  const byPlayer = new Map(standings.map((row) => [row.playerId, row]));
  return rows.map((row) => {
    const standing = byPlayer.get(row.playerId);
    return {
      playerId: row.playerId,
      displayName: row.displayName,
      place: row.place,
      record: standing === undefined ? "" : formatPlayerRecord(standing, true),
    };
  });
}

function GroupCutStandingsView({
  cutSize,
  legendTiebreak,
  groupStage,
  rounds,
  standings,
  legendCardByPlayer,
  metaShares,
  live,
}: {
  cutSize: CutSize;
  legendTiebreak: boolean;
  groupStage: GroupStageView;
  rounds: PodRoundResponse[];
  standings: PodStandingRow[];
  legendCardByPlayer: ReadonlyMap<string, string | null>;
  metaShares?: { id: string; shares: LegendMetaShareView[] };
  live: boolean;
}) {
  const finalRows = groupStage.finalStandings;
  return (
    <>
      {finalRows === null ? null : (
        <FinalStandingsPodium rows={finalRows} standings={standings} cutSize={cutSize} />
      )}
      <CutBracketCompact rounds={rounds} cutSize={cutSize} groupStage={groupStage} />
      {finalRows === null ? null : (
        <>
          {live ? (
            <TournamentLegendFinishes
              entries={bestFinishPerLegend(
                finalRowFinishes(finalRows, standings),
                legendCardByPlayer,
              )}
              cutSize={cutSize}
            />
          ) : null}
          <FinalStandingsCard
            rows={finalRows}
            cutSize={cutSize}
            rounds={rounds}
            legendByPlayer={legendsByPlayer(groupStage)}
            standings={standings}
          />
        </>
      )}
      <GroupCutStandings
        groupStage={groupStage}
        standings={standings}
        cutSize={cutSize}
        legendTiebreak={legendTiebreak}
        metaShares={live ? metaShares : undefined}
      />
    </>
  );
}

export function StandingsBody({
  format,
  cutSize,
  legendTiebreak,
  pairingStyle,
  playMode,
  regionsEnabled,
  standings,
  rounds,
  groupStage,
  legendCardByPlayer,
  live,
  completed,
  metaShares,
}: {
  format: PodReportResponse["format"];
  cutSize: CutSize;
  legendTiebreak: boolean;
  pairingStyle: PodReportResponse["pairingStyle"];
  playMode: PodReportResponse["playMode"];
  regionsEnabled: boolean;
  standings: PodStandingRow[];
  rounds: PodRoundResponse[];
  groupStage: GroupStageView | null;
  legendCardByPlayer: ReadonlyMap<string, string | null>;
  live: boolean;
  completed: boolean;
  metaShares?: { id: string; shares: LegendMetaShareView[] };
}) {
  if (isGroupCutStandings(format, groupStage)) {
    return (
      <GroupCutStandingsView
        cutSize={cutSize}
        legendTiebreak={legendTiebreak}
        groupStage={groupStage}
        rounds={rounds}
        standings={standings}
        legendCardByPlayer={legendCardByPlayer}
        metaShares={metaShares}
        live={live}
      />
    );
  }
  const variant = standingsVariant(pairingStyle);
  return (
    <>
      <StandingsPodium standings={standings} variant={variant} playMode={playMode} />
      {completed && live ? (
        <TournamentLegendFinishes
          entries={bestFinishPerLegend(
            rankedStandings(standings).map(({ row, rank }) => ({
              playerId: row.playerId,
              displayName: row.displayName,
              place: rank,
              record: formatPlayerRecord(row, variant === "swiss"),
            })),
            legendCardByPlayer,
          )}
        />
      ) : null}
      <StandingsTable
        standings={standings}
        variant={variant}
        playMode={playMode}
        regionsEnabled={regionsEnabled}
        rounds={rounds}
        legendByPlayer={legendCardByPlayer}
      />
      {regionsEnabled ? <RegionOverview standings={standings} /> : null}
    </>
  );
}

type StandingsSettings = Pick<
  PodReportResponse,
  | "format"
  | "cutSize"
  | "legendTiebreak"
  | "pairingStyle"
  | "playMode"
  | "regionsEnabled"
  | "status"
>;

type StandingsData = Pick<PodStandingsSnapshot, "standings" | "rounds" | "groupStage">;

interface SettledStandingsProps {
  settings: StandingsSettings;
  data: StandingsData;
  legendCardByPlayer: ReadonlyMap<string, string | null>;
  live: boolean;
  metaShares?: { id: string; shares: LegendMetaShareView[] };
}

function SettledStandings({
  settings,
  data,
  legendCardByPlayer,
  live,
  metaShares,
}: SettledStandingsProps) {
  return (
    <StandingsBody
      format={settings.format}
      cutSize={settings.cutSize}
      legendTiebreak={settings.legendTiebreak}
      pairingStyle={settings.pairingStyle}
      playMode={settings.playMode}
      regionsEnabled={settings.regionsEnabled}
      standings={data.standings}
      rounds={data.rounds}
      groupStage={data.groupStage}
      legendCardByPlayer={legendCardByPlayer}
      live={live}
      completed={settings.status === "completed"}
      metaShares={metaShares}
    />
  );
}

interface SnapshotProps {
  settings: StandingsSettings;
  round: number;
  legendCardByPlayer: ReadonlyMap<string, string | null>;
}

function TournamentSnapshot({ id, round, ...rest }: SnapshotProps & { id: string }) {
  const { data } = useStandingsSnapshot(id, round);
  return <SettledStandings {...rest} data={data} live={false} />;
}

function ReportSnapshot({ token, round, ...rest }: SnapshotProps & { token: string }) {
  const { data } = useReportStandingsSnapshot(token, round);
  return <SettledStandings {...rest} data={data} live={false} />;
}

export type StandingsSnapshotSource =
  | { kind: "tournament"; id: string }
  | { kind: "report"; token: string };

export function StandingsWithSnapshots({
  source,
  settings,
  data,
  legendCardByPlayer,
  metaShares,
  requestedRound,
  onSelectRound,
}: {
  source: StandingsSnapshotSource;
  settings: StandingsSettings;
  data: StandingsData;
  legendCardByPlayer: ReadonlyMap<string, string | null>;
  metaShares?: { id: string; shares: LegendMetaShareView[] };
  requestedRound?: number;
  onSelectRound: (round: number | null) => void;
}) {
  const latestRound = latestSnapshotRound(
    data.rounds,
    isGroupCutStandings(settings.format, data.groupStage),
  );
  const snapshot = snapshotRound(requestedRound, latestRound);
  return (
    <div className="flex flex-col gap-6">
      <StandingsRoundPicker
        latestRound={latestRound}
        selected={snapshot}
        onSelect={onSelectRound}
      />
      {snapshot === null ? (
        <SettledStandings
          settings={settings}
          data={data}
          legendCardByPlayer={legendCardByPlayer}
          live
          metaShares={metaShares}
        />
      ) : source.kind === "report" ? (
        <ReportSnapshot
          token={source.token}
          round={snapshot}
          settings={settings}
          legendCardByPlayer={legendCardByPlayer}
        />
      ) : (
        <TournamentSnapshot
          id={source.id}
          round={snapshot}
          settings={settings}
          legendCardByPlayer={legendCardByPlayer}
        />
      )}
    </div>
  );
}

import type { TournamentDetailResponse } from "@openrift/shared/types/api/tournament";
import { useNavigate } from "@tanstack/react-router";

import { StandingsWithSnapshots } from "@/features/tournaments/components/standings-body";
import { useTournamentRunState } from "@/features/tournaments/hooks/use-tournament-run";
import { canManageTournament } from "@/features/tournaments/lib/tournament-display";

export function TournamentStandingsTab({
  id,
  detail,
  round,
}: {
  id: string;
  detail: TournamentDetailResponse;
  round?: number;
}) {
  const { data } = useTournamentRunState(id);
  const navigate = useNavigate();
  const legendCardByPlayer = new Map(
    data.players.map((player) => [player.id, player.legendCardId] as const),
  );
  const pickRound = (picked: number | null) =>
    void navigate({
      to: "/tournaments/$id/standings",
      params: { id },
      search: picked === null ? {} : { round: picked },
    });

  return (
    <StandingsWithSnapshots
      source={{ kind: "tournament", id }}
      settings={data.tournament}
      data={data}
      legendCardByPlayer={legendCardByPlayer}
      metaShares={
        canManageTournament(detail.myRoles) ? { id, shares: data.legendMetaShares } : undefined
      }
      requestedRound={round}
      onSelectRound={pickRound}
    />
  );
}

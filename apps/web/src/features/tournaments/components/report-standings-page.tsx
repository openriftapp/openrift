import { useNavigate, getRouteApi } from "@tanstack/react-router";

import { StandingsWithSnapshots } from "@/features/tournaments/components/standings-body";
import { TournamentReportFrame } from "@/features/tournaments/components/tournament-shell";

const routeApi = getRouteApi("/_app/tournaments_/report/$token_/standings");

export function ReportStandingsPage() {
  const { token } = routeApi.useParams();
  const { round } = routeApi.useSearch();
  const navigate = useNavigate();
  const pickRound = (picked: number | null) =>
    void navigate({
      to: "/tournaments/report/$token/standings",
      params: { token },
      search: picked === null ? {} : { round: picked },
    });
  return (
    <TournamentReportFrame
      token={token}
      active="standings"
      render={(data) => (
        <StandingsWithSnapshots
          source={{ kind: "report", token }}
          settings={data}
          data={data}
          legendCardByPlayer={
            new Map(
              data.playerLegends.map((legend) => [legend.playerId, legend.legendCardId] as const),
            )
          }
          requestedRound={round}
          onSelectRound={pickRound}
        />
      )}
    />
  );
}

import { legendNameParts } from "@openrift/shared/card-name";
import { imageSrcSet, imageUrl } from "@openrift/shared/image-url";
import type {
  PodStandingRow,
  PodTournamentDetailResponse,
} from "@openrift/shared/types/api/pod-tournament";
import { Suspense } from "react";

import { ArtBandBackdrop } from "@/components/art-band-backdrop";
import { ChampionBlock } from "@/components/deck-identity/champion-block";
import { Card } from "@/components/ui/card";
import { UserAvatar } from "@/components/user-avatar";
import { useCards } from "@/features/cards/hooks/use-cards";
import { MetaIdentity } from "@/features/meta/components/meta-identity";
import { participantName } from "@/features/tournaments/lib/participant-name";
import { formatPlayerRecord, standingRanks } from "@/features/tournaments/lib/standings-display";
import { useHydrated } from "@/hooks/use-hydrated";
import { m } from "@/paraglide/messages.js";

interface Champion {
  playerId: string;
  displayName: string;
  image: string | null;
  gravatarHash: string | null;
  record: string | null;
  legendCardId: string | null;
}

/** The final standings name the champion for a cut; otherwise the sole leader on points. */
export function tournamentChampion(
  run: PodTournamentDetailResponse,
  swiss: boolean,
): Champion | null {
  const byPlayer = new Map(run.standings.map((row) => [row.playerId, row]));
  const legendOf = new Map(run.players.map((player) => [player.id, player.legendCardId]));
  const build = (row: PodStandingRow | undefined, playerId: string, displayName: string) => ({
    playerId,
    displayName,
    image: row?.image ?? null,
    gravatarHash: row?.gravatarHash ?? null,
    record: row === undefined ? null : formatPlayerRecord(row, swiss),
    legendCardId: legendOf.get(playerId) ?? null,
  });

  const cutWinner = run.groupStage?.finalStandings?.[0];
  if (cutWinner !== undefined) {
    return build(
      byPlayer.get(cutWinner.playerId),
      cutWinner.playerId,
      participantName(cutWinner.displayName),
    );
  }
  const played = run.standings.filter((row) => row.roundsPlayed > 0);
  const leader = played[0];
  if (leader === undefined || standingRanks(played)[1] === 1) {
    return null;
  }
  return build(leader, leader.playerId, participantName(leader.displayName));
}

function ChampionAvatar({ champion }: { champion: Champion }) {
  return (
    <UserAvatar
      name={champion.displayName}
      image={champion.image}
      gravatarHash={champion.gravatarHash}
      size="lg"
      className="shrink-0"
    />
  );
}

function PlateBody({ champion }: { champion: Champion }) {
  const { printingsByCardId } = useCards();
  const printing =
    champion.legendCardId === null ? undefined : printingsByCardId.get(champion.legendCardId)?.[0];
  const image = printing?.images[0];
  const art = image === undefined ? null : imageUrl(image.imageId, "400w");
  return (
    <>
      <ArtBandBackdrop thumbnail={art} domains={printing?.card.domains ?? []} />
      <ChampionBlock
        className="relative p-5"
        leading={<ChampionAvatar champion={champion} />}
        label={m.tournaments_champion_label()}
        name={champion.displayName}
        record={champion.record}
        legend={
          printing === undefined ? null : (
            <MetaIdentity
              legend={legendNameParts(printing.card)}
              slug={printing.card.slug}
              domains={printing.card.domains}
              layout="stacked"
              className="text-sm"
            />
          )
        }
        art={
          art === null || image === undefined
            ? null
            : {
                src: art,
                srcSet: imageSrcSet(image.imageId, ["120w", "240w", "400w"]),
                sizes: "80px",
              }
        }
      />
    </>
  );
}

function PlainPlate({ champion }: { champion: Champion }) {
  return (
    <ChampionBlock
      className="relative p-5"
      leading={<ChampionAvatar champion={champion} />}
      label={m.tournaments_champion_label()}
      name={champion.displayName}
      record={champion.record}
    />
  );
}

export function ChampionPlate({
  run,
  swiss,
}: {
  run: PodTournamentDetailResponse;
  swiss: boolean;
}) {
  const hydrated = useHydrated();
  const champion = tournamentChampion(run, swiss);
  if (champion === null) {
    return null;
  }
  return (
    <Card className="relative gap-0 overflow-hidden py-0">
      {hydrated && champion.legendCardId !== null ? (
        <Suspense fallback={<PlainPlate champion={champion} />}>
          <PlateBody champion={champion} />
        </Suspense>
      ) : (
        <PlainPlate champion={champion} />
      )}
    </Card>
  );
}

import { RankBand } from "@/components/ui/rank-band";
import { formatRank } from "@/features/meta/lib/meta-format";

export function MetaRankBand({ rank, rankIsTier }: { rank: number; rankIsTier: boolean }) {
  return (
    <RankBand
      rank={rank}
      text={formatRank(rank, rankIsTier)}
      filled={false}
      className="w-16 shrink-0"
    />
  );
}

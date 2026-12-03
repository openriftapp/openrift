import { WellKnown } from "@openrift/shared/well-known";
import { Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useAdminCardDetail } from "@/features/admin/hooks/use-admin-card-queries";
import { unlinkedGroupCandidates } from "@/features/admin/lib/candidate-groups";
import type { CandidateSidePick } from "@/features/admin/lib/printing-fields";
import { candidateRowSummary } from "@/features/admin/lib/printing-fields";
import { CatalogCardSlugSearch } from "@/features/cards/components/catalog-card-slug-search";

export function CandidateSideSearch({
  language,
  disabled = false,
  onPick,
}: {
  language: string;
  disabled?: boolean;
  onPick: (pick: CandidateSidePick) => void;
}) {
  const [cardSlug, setCardSlug] = useState("");
  const { data: detail, isPending } = useAdminCardDetail(cardSlug);

  if (cardSlug === "") {
    return (
      <Suspense fallback={<Skeleton className="h-8 w-full" />}>
        <CatalogCardSlugSearch onPick={setCardSlug} />
      </Suspense>
    );
  }

  const cardId = detail?.card?.id;
  const shown = new Set<string>();
  const rows: CandidateSidePick[] = [];
  if (detail && cardId !== undefined) {
    for (const candidate of detail.candidatePrintings) {
      if (
        candidate.printingId !== null ||
        shown.has(candidate.id) ||
        (candidate.language ?? WellKnown.language.EN) !== language
      ) {
        continue;
      }
      const group = unlinkedGroupCandidates(detail, candidate.id);
      for (const member of group) {
        shown.add(member.id);
      }
      rows.push({ cardId, candidate, candidatePrintingIds: group.map((member) => member.id) });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{detail?.card?.name ?? cardSlug}</span>
        <Button size="xs" variant="ghost" onClick={() => setCardSlug("")}>
          Other card
        </Button>
      </div>
      {isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>
          <EmptyDescription>No unlinked {language} rows on this card.</EmptyDescription>
        </Empty>
      ) : (
        rows.map((row) => (
          <Button
            key={row.candidate.id}
            variant="outline"
            className="w-full justify-start"
            disabled={disabled}
            onClick={() => onPick(row)}
          >
            {row.candidate.shortCode} · {candidateRowSummary(row.candidate)}
          </Button>
        ))
      )}
    </div>
  );
}

import type { CandidateCardSummaryResponse } from "@openrift/shared/types/api/admin";
import { Link } from "@tanstack/react-router";

import { TextLink } from "@/components/ui/text-link";
import type { CardReviewNavSearch } from "@/features/admin/hooks/use-card-review-navigation";

export function CardNameCell({
  row,
  search,
}: {
  row: CandidateCardSummaryResponse;
  search?: CardReviewNavSearch & { section?: "attention" | "marketplace" };
}) {
  // A name with no letters or digits at all normalizes to "", the lookup key
  // for the unmatched-card route: render as plain text.
  const linkable = Boolean(row.cardSlug) || row.normalizedName !== "";

  if (!linkable) {
    return <span className="font-medium">{row.name}</span>;
  }

  return (
    <TextLink
      variant="inherit"
      className="font-medium"
      render={
        row.cardSlug ? (
          <Link to="/admin/cards/$cardSlug" params={{ cardSlug: row.cardSlug }} search={search} />
        ) : (
          <Link to="/admin/cards/new/$name" params={{ name: row.normalizedName }} />
        )
      }
    >
      {row.name}
    </TextLink>
  );
}

import { useQuery } from "@tanstack/react-query";

import { useAdminAccess } from "@/features/admin/hooks/use-admin";
import { hasAdminSection } from "@/features/admin/lib/admin-sections";
import { listingsQueryOptions } from "@/features/catalog-workspace/lib/listings-queries";
import {
  reviewCardsQueryOptions,
  selectCardReviewQueue,
} from "@/features/catalog-workspace/lib/review-cards";

export interface WorkspaceWorkCounts {
  cards: number;
  printings: number;
  faces: number;
  listings: number | undefined;
}

export function useWorkspaceWorkCounts({
  enabled = true,
  listings: withListings = false,
}: {
  enabled?: boolean;
  listings?: boolean;
} = {}): WorkspaceWorkCounts | undefined {
  const { data: access } = useAdminAccess();
  const canReview = enabled && hasAdminSection(access, "card-review");
  const { data: review } = useQuery({ ...reviewCardsQueryOptions(), enabled: canReview });
  const listingsAllowed = canReview && withListings && access?.isAdmin === true;
  const { data: listings } = useQuery({ ...listingsQueryOptions(), enabled: listingsAllowed });
  if (!canReview || review === undefined) {
    return undefined;
  }
  return {
    cards: selectCardReviewQueue(review.cards).length,
    printings: review.counts.printings,
    faces: review.counts.faces,
    listings: listingsAllowed ? listings?.cards.length : undefined,
  };
}

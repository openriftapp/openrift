import type { UnifiedMappingPrintingResponse } from "@openrift/shared/types/api/admin";

import { displayedProductLanguage } from "@/features/admin/lib/marketplace-product-entries";
import type { CardListingRow } from "@/features/catalog-workspace/lib/card-listing-rows";

export interface ListingTarget {
  finish: string;
  language: string | undefined;
  markers: boolean;
}

export type MatchTier = "match" | "one" | "two" | "none";

export interface RankedPrinting {
  printing: UnifiedMappingPrintingResponse;
  tier: MatchTier;
}

export function listingHighlight(
  row: Pick<CardListingRow, "marketplace" | "product">,
): ListingTarget {
  return {
    finish: row.product.finish,
    language: displayedProductLanguage(row.marketplace, row.product.language) ?? undefined,
    markers: row.product.groupKind === "special",
  };
}

function mismatchCount(
  printing: Pick<UnifiedMappingPrintingResponse, "finish" | "language" | "markerSlugs">,
  target: ListingTarget,
): number {
  return [
    target.language !== undefined && printing.language !== target.language,
    printing.finish !== target.finish,
    printing.markerSlugs.length > 0 !== target.markers,
  ].filter(Boolean).length;
}

export function rankListingPrintings(
  printings: readonly UnifiedMappingPrintingResponse[],
  target: ListingTarget,
): RankedPrinting[] {
  const attributes = target.language === undefined ? 2 : 3;
  return printings
    .map((printing) => {
      const misses = mismatchCount(printing, target);
      const tier: MatchTier =
        misses === attributes ? "none" : misses === 0 ? "match" : misses === 1 ? "one" : "two";
      return { printing, misses, tier };
    })
    .toSorted((a, b) => a.misses - b.misses)
    .map(({ printing, tier }) => ({ printing, tier }));
}

import { filterCards } from "@openrift/shared/filters";
import { sideKey } from "@openrift/shared/printing-side";
import type { ListEntryDetailResponse, ListKind } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";

import { useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { useCardSearchContext } from "@/features/cards/hooks/use-card-search-context";
import { useCards } from "@/features/cards/hooks/use-cards";
import { usePrices } from "@/features/cards/hooks/use-prices";
import { useOwnedCount } from "@/features/collections/hooks/use-owned-count";
import {
  applyOwnedBucketFilter,
  applyOwnedCountFilter,
} from "@/features/collections/lib/owned-bucket";
import { useListCopySearch } from "@/features/lists/hooks/use-list-copy-search";
import { isRuleSourced, listGridSource } from "@/features/lists/lib/list-entries";
import { useSession } from "@/hooks/use-session";
import { useDisplayStore } from "@/stores/display-store";

export interface FilteredListEntries {
  hasActiveFilters: boolean;
  filteredEntries: ListEntryDetailResponse[];
}

const NO_SOURCES: readonly string[] = [];

/**
 * Mirrors `useListEntryBrowserData`'s browse-mode pipeline minus sorting,
 * grouping, and dedupe, which reshape the grid but don't change its membership.
 */
export function useFilteredListEntries(
  kind: ListKind,
  entries: readonly ListEntryDetailResponse[],
): FilteredListEntries {
  const { allPrintings, sidesByPrinting, printingsById, printingsByCardId } = useCards();
  const { filters, filterState, hasActiveFilters } = useFilterValues();
  const { data: session } = useSession();
  const { data: ownedCountByPrinting } = useOwnedCount(Boolean(session?.user));
  const prices = usePrices();
  const favoriteMarketplace = useDisplayStore((state) => state.marketplaceOrder[0]);
  const getPrice = (printing: Printing) => prices.get(printing.printingId, favoriteMarketplace);
  const copySearch = useListCopySearch({
    kind,
    entries,
    filters,
    getPrice,
    priceLookup: prices,
  });
  const searchContext = useCardSearchContext({
    getPrice,
    priceLookup: prices,
    ...copySearch.list,
  });

  const ownedFilterActive = filters.ownedFilter.length > 0;
  const { listPrintings, entriesBySideKey, quantity, owned } = listGridSource(
    kind,
    copySearch.entries,
    entries.some((entry) => isRuleSourced(entry.source)) ? filterState.entrySource : NO_SOURCES,
    printingsById,
    printingsByCardId,
    sidesByPrinting,
    allPrintings,
    ownedFilterActive ? ownedCountByPrinting : undefined,
  );

  let kept = filterCards(listPrintings, filters, searchContext);
  if (owned && ownedFilterActive) {
    kept = applyOwnedBucketFilter(kept, filters.ownedFilter, owned, "printing");
  }
  if (filters.ownedCountMin !== null || filters.ownedCountMax !== null) {
    kept = applyOwnedCountFilter(
      kept,
      filters.ownedCountMin,
      filters.ownedCountMax,
      quantity,
      "printing",
    );
  }

  return {
    hasActiveFilters,
    filteredEntries: [
      ...new Set(kept.flatMap((printing) => entriesBySideKey.get(sideKey(printing)) ?? [])),
    ],
  };
}

import { countPrintings } from "@openrift/shared/printing-side";
import type { ListEntryDetailResponse, ListKind } from "@openrift/shared/types/api/list";
import { useEffect } from "react";

import { useCardData } from "@/features/cards/hooks/use-card-data";
import { useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { useCardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCards } from "@/features/cards/hooks/use-cards";
import { filterPrintingsByLanguages } from "@/features/cards/lib/filter-printings-by-languages";
import { useOwnedCount } from "@/features/collections/hooks/use-owned-count";
import { maxOwnedCount } from "@/features/collections/lib/owned-bucket";
import { useListCopySearch } from "@/features/lists/hooks/use-list-copy-search";
import {
  buildEntryByKey,
  buildItems,
  buildItemsFromCatalog,
  buildPrintingByEntryId,
  cardCountsBySide,
  collectListPrintings,
  isRuleSourced,
  kindToView,
  listGridSource,
  listQuantityByPrinting,
} from "@/features/lists/lib/list-entries";
import { useListEntriesStoreApi } from "@/features/lists/stores/list-entries-store";
import { useDisplayLanguages } from "@/hooks/use-display-languages";
import { useChannelRegistry } from "@/hooks/use-enums";
import { useSession } from "@/hooks/use-session";
import { useDisplayStore } from "@/stores/display-store";

const NO_SOURCES: readonly string[] = [];
const NO_COUNTS: { quantity?: Record<string, number>; owned?: Record<string, number> } = {};

export interface UseListEntryBrowserDataParams {
  kind: ListKind;
  entries: ListEntryDetailResponse[];
  showLibrary: boolean;
}

export function useListEntryBrowserData({
  kind,
  entries,
  showLibrary,
}: UseListEntryBrowserDataParams) {
  const { allPrintings, printingsById, printingsByCardId, sets, sidesByPrinting } = useCards();
  const display = useCardThumbnailDisplay();
  const showImages = useDisplayStore((state) => state.showImages);
  const channels = useChannelRegistry();

  const { data: session } = useSession();
  const { data: ownedCountByPrinting } = useOwnedCount(Boolean(session?.user));

  const { filters, filterState, sortBy, sortDir, groupBy, groupDir, hasActiveFilters } =
    useFilterValues();
  const view: "cards" | "printings" | "copies" = kindToView(kind);
  // useCardData and CardCell only support "cards" | "printings"; "copies" expands per-entry below.
  const dataView: "cards" | "printings" = view === "copies" ? "printings" : view;

  // Each map is threaded only while its filter is active: both change on every +/-,
  // and an unused map would still invalidate useCardData's memoization.
  const ownedFilterActive = filters.ownedFilter.length > 0;
  const copySearch = useListCopySearch({
    kind,
    entries,
    filters,
    getPrice: (printing) => display.prices.get(printing.printingId, display.favoriteMarketplace),
    priceLookup: display.prices,
    getOwnedCount: ownedFilterActive
      ? (printing) => ownedCountByPrinting?.[printing.printingId]
      : undefined,
  });

  const entrySourceAvailable = !showLibrary && entries.some((entry) => isRuleSourced(entry.source));
  const fullList = collectListPrintings(entries, printingsById, printingsByCardId, sidesByPrinting);

  const copiesFilterActive = filters.ownedCountMin !== null || filters.ownedCountMax !== null;
  const { listPrintings, entriesBySideKey, quantity, owned } = listGridSource(
    kind,
    copySearch.entries,
    entrySourceAvailable ? filterState.entrySource : NO_SOURCES,
    printingsById,
    printingsByCardId,
    sidesByPrinting,
    allPrintings,
    ownedFilterActive ? ownedCountByPrinting : undefined,
  );
  const copiesCountMax = maxOwnedCount(listPrintings, quantity, "printing");
  const libraryCountsNeeded = showLibrary && (ownedFilterActive || copiesFilterActive);
  const libraryCounts = libraryCountsNeeded
    ? kind === "card"
      ? cardCountsBySide(
          allPrintings,
          entries,
          allPrintings,
          ownedFilterActive ? ownedCountByPrinting : undefined,
        )
      : {
          quantity: listQuantityByPrinting(entries, printingsById, printingsByCardId),
          owned: ownedFilterActive ? ownedCountByPrinting : undefined,
        }
    : NO_COUNTS;

  const {
    sortedCards: listSortedCards,
    printingsByCardId: listPrintingsByCardId,
    priceRangeByCardId: listPriceRangeByCardId,
    availableFilters: listAvailableFilters,
    availableLanguages: listAvailableLanguages,
    filterCounts: listFilterCounts,
    setDisplayLabel: listSetDisplayLabel,
    filteredCount: listFilteredCount,
    searchAlternatives: listSearchAlternatives,
  } = useCardData({
    allPrintings: listPrintings,
    sets,
    filters,
    sortBy,
    sortDir,
    view: dataView,
    groupBy,
    ownedCountByPrinting: owned,
    copiesCountByPrinting: copiesFilterActive ? quantity : undefined,
    countBucketBy: "printing",
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    favoriteMarketplace: display.favoriteMarketplace,
    prices: display.prices,
    metaEnabled: !showLibrary,
    channels,
    copySearch: copySearch.list,
  });

  // Computed unconditionally (not gated on showLibrary) so useCardData's memoization keeps toggling cheap.
  const {
    sortedCards: catalogSortedCards,
    printingsByCardId: catalogPrintingsByCardId,
    priceRangeByCardId: catalogPriceRangeByCardId,
    availableFilters: catalogAvailableFilters,
    availableLanguages: catalogAvailableLanguages,
    filterCounts: catalogFilterCounts,
    setDisplayLabel: catalogSetDisplayLabel,
    totalUniqueCards: catalogTotalUniqueCards,
    filteredCount: catalogFilteredCount,
    searchAlternatives: catalogSearchAlternatives,
  } = useCardData({
    allPrintings,
    sets,
    filters,
    sortBy,
    sortDir,
    view: dataView,
    groupBy,
    ownedCountByPrinting: libraryCounts.owned,
    copiesCountByPrinting: copiesFilterActive ? libraryCounts.quantity : undefined,
    countBucketBy: kind === "card" ? "printing" : undefined,
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    favoriteMarketplace: display.favoriteMarketplace,
    prices: display.prices,
    metaEnabled: showLibrary,
    channels,
    copySearch: copySearch.personal,
  });

  const sortedCards = showLibrary ? catalogSortedCards : listSortedCards;
  const filteredPrintingsByCardId = showLibrary ? catalogPrintingsByCardId : listPrintingsByCardId;
  const priceRangeByCardId = showLibrary ? catalogPriceRangeByCardId : listPriceRangeByCardId;
  const availableFilters = showLibrary ? catalogAvailableFilters : listAvailableFilters;
  const availableLanguages = showLibrary ? catalogAvailableLanguages : listAvailableLanguages;
  const filterCounts = showLibrary ? catalogFilterCounts : listFilterCounts;
  const setDisplayLabel = showLibrary ? catalogSetDisplayLabel : listSetDisplayLabel;
  const totalUniqueCards = showLibrary
    ? catalogTotalUniqueCards
    : dataView === "cards"
      ? new Set(fullList.listPrintings.map((printing) => printing.cardId)).size
      : countPrintings(fullList.listPrintings);
  const filteredCount = showLibrary ? catalogFilteredCount : listFilteredCount;
  const searchAlternatives = showLibrary ? catalogSearchAlternatives : listSearchAlternatives;

  const userLanguages = useDisplayLanguages();
  const userScopedPrintingsByCardId = filterPrintingsByLanguages(printingsByCardId, userLanguages);

  const { items, entryByItemId } = showLibrary
    ? buildItemsFromCatalog(sortedCards)
    : buildItems(view, sortedCards, entriesBySideKey);

  const entryByKey = buildEntryByKey(kind, entries);
  const printingByEntryId = buildPrintingByEntryId(items, entryByItemId);

  // Effect deps are the recomputed maps directly: their identities stay stable across
  // renders when entries don't change, so cells can self-subscribe via the store.
  const listEntriesStore = useListEntriesStoreApi();
  useEffect(() => {
    listEntriesStore.getState().setEntries(entryByItemId, entryByKey, printingByEntryId);
  }, [listEntriesStore, entryByItemId, entryByKey, printingByEntryId]);

  return {
    allPrintings,
    sets,
    display,
    showImages,
    groupBy,
    groupDir,
    hasActiveFilters,
    view,
    dataView,
    listPrintings: fullList.listPrintings,
    entriesBySideKey: fullList.entriesBySideKey,
    filteredPrintingsByCardId,
    priceRangeByCardId,
    availableFilters,
    availableLanguages,
    filterCounts,
    setDisplayLabel,
    totalUniqueCards,
    filteredCount,
    searchAlternatives,
    copiesCountMax,
    entrySourceAvailable,
    userScopedPrintingsByCardId,
    items,
    entryByItemId,
    entryByKey,
    printingByEntryId,
  };
}

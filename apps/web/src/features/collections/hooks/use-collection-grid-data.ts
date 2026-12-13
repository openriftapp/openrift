import { ownedTotalsByCard } from "@openrift/shared/printing-side";
import { searchUsesCopyKeys } from "@openrift/shared/search-query/evaluate";
import type { SearchOrder } from "@openrift/shared/search-query/keys";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { Printing } from "@openrift/shared/types/catalog";
import type { Marketplace } from "@openrift/shared/types/pricing";
import type { GroupByField, SortDirection, SortOption } from "@openrift/shared/types/search";
import { useDeferredValue, useEffect, useState } from "react";

import { useCardData } from "@/features/cards/hooks/use-card-data";
import type { useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { useFilterCountsVisible } from "@/features/cards/hooks/use-filter-counts-visible";
import { filterPrintingsByLanguages } from "@/features/cards/lib/filter-printings-by-languages";
import { useCollectionCardData } from "@/features/collections/hooks/use-collection-card-data";
import { useCollectionsMap } from "@/features/collections/hooks/use-collections";
import { useOwnedCopySearch } from "@/features/collections/hooks/use-owned-copy-search";
import { useOwnedCount } from "@/features/collections/hooks/use-owned-count";
import { maxOwnedCount } from "@/features/collections/lib/owned-bucket";
import { useFriendGroupsList, useGroupBoxWants } from "@/features/groups/hooks/use-friend-groups";
import { useChannelRegistry } from "@/hooks/use-enums";
import { useSession } from "@/hooks/use-session";
import type { GroupInfo } from "@/lib/card-group-types";

const EMPTY_SORTED_CARDS: Printing[] = [];

interface UseCollectionGridDataParams {
  collectionId?: string;
  filters: ReturnType<typeof useFilterValues>["filters"];
  sortBy: SortOption | SearchOrder;
  sortDir: SortDirection;
  view: "cards" | "printings" | "copies";
  groupBy: GroupByField;
  showLibrary: boolean;
  /** Inert outside a group bulk box, which is the only place the toggle shows. */
  wantedOnly: boolean;
  allPrintings: Printing[];
  sets: GroupInfo[];
  catalogAllPrintingsByCardId: Map<string, Printing[]>;
  favoriteMarketplace: Marketplace;
  prices: PriceLookup;
}

export function useCollectionGridData({
  collectionId,
  filters,
  sortBy,
  sortDir,
  view,
  groupBy,
  showLibrary,
  wantedOnly,
  allPrintings,
  sets,
  catalogAllPrintingsByCardId,
  favoriteMarketplace,
  prices,
}: UseCollectionGridDataParams) {
  const collectionsMap = useCollectionsMap();
  const channels = useChannelRegistry();
  const countsVisible = useFilterCountsVisible();
  const { data: session } = useSession();
  const { data: ownedCountByPrinting } = useOwnedCount(Boolean(session?.user));

  const languageFilter = filters.languages;

  // "copies" is a collection-only UI concept — at the data level it behaves like "printings"
  const dataView = view === "copies" ? "printings" : view;

  const ownedFilterActive =
    filters.ownedFilter.length > 0 ||
    filters.ownedCountMin !== null ||
    filters.ownedCountMax !== null;

  // A group bulk box has no personal owner, so the Owned/Copies filter measures
  // the viewer's personal playset shortfall summed across every variant they
  // own, not the box's own stock.
  const currentCollection = collectionId ? collectionsMap.get(collectionId) : undefined;
  const isGroupCollection = Boolean(currentCollection?.groupId);
  const personalCardTotals: Record<string, number> =
    isGroupCollection && ownedCountByPrinting
      ? Object.fromEntries(ownedTotalsByCard(allPrintings, ownedCountByPrinting))
      : {};

  // The wants endpoint is group-scoped; resolve the slug from the groups list.
  const groupId = currentCollection?.groupId ?? undefined;
  const { data: groupsData } = useFriendGroupsList(isGroupCollection);
  const groupSlug = groupId
    ? groupsData?.items.find((group) => group.id === groupId)?.slug
    : undefined;
  const boxWants = useGroupBoxWants(groupSlug);

  const copySearch = useOwnedCopySearch(showLibrary && searchUsesCopyKeys(filters.search));

  const tileGroupBy: GroupByField = dataView === "cards" && !showLibrary ? groupBy : "none";

  const {
    availableFilters: collectionAvailableFilters,
    availableLanguages: collectionAvailableLanguages,
    filterCounts: collectionFilterCounts,
    sortedCards: collectionSortedCards,
    selectableCopyIds,
    printingsByCardId: collectionPrintingsByCardId,
    stacks,
    allStacks,
    totalCopies,
    collectionIdByCopyId,
    stackByPrintingId,
    totalUniqueCards: collectionTotalUniqueCards,
    ownedCountMax: collectionOwnedCountMax,
    setDisplayLabel: collectionSetDisplayLabel,
    isReady: copiesReady,
    searchAlternatives: collectionSearchAlternatives,
  } = useCollectionCardData({
    collectionId,
    filters,
    sortBy,
    sortDir,
    view: dataView,
    groupBy,
    sets,
    favoriteMarketplace,
    prices,
    languageOrder: languageFilter,
    channels,
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    // Applied whenever this is a group box, not only once an owned filter is
    // active, or the Copies slider max flips basis on the first interaction.
    ownedCardTotalOverride: isGroupCollection ? personalCardTotals : undefined,
    copyFacets: filters.copyFacets,
    // Library tiles show every copy in this collection; the catalog grid applies the search.
    narrowCopies: !showLibrary,
    countsEnabled: countsVisible,
  });

  const {
    availableFilters: catalogAvailableFilters,
    availableLanguages: catalogAvailableLanguages,
    filterCounts: catalogFilterCounts,
    sortedCards: catalogSortedCards,
    printingsByCardId: catalogPrintingsByCardId,
    priceRangeByCardId: catalogPriceRangeByCardId,
    totalUniqueCards: catalogTotalUniqueCards,
    setDisplayLabel: catalogSetDisplayLabel,
    searchAlternatives: catalogSearchAlternatives,
  } = useCardData({
    allPrintings,
    sets,
    filters,
    sortBy,
    sortDir,
    view: dataView,
    // Not threading groupBy: the cell renderer assumes one cell per cardId
    // for sibling/variant logic.
    //
    // Passing ownedCountByPrinting unconditionally would bust this hook's
    // memo on every +/- and force every visible cell to re-render.
    ownedCountByPrinting: ownedFilterActive ? ownedCountByPrinting : undefined,
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    favoriteMarketplace,
    prices,
    metaEnabled: showLibrary,
    countsEnabled: countsVisible,
    channels,
    copySearch,
  });

  const availableFilters = showLibrary ? catalogAvailableFilters : collectionAvailableFilters;
  const availableLanguages = showLibrary ? catalogAvailableLanguages : collectionAvailableLanguages;
  const filterCounts = showLibrary ? catalogFilterCounts : collectionFilterCounts;
  const activeSortedCards = showLibrary ? catalogSortedCards : collectionSortedCards;
  // The cards view collapses a card's variants into one tile whose
  // representative printing needn't be the wanted one, so it matches on the
  // card; every other view has one tile per printing and matches on that.
  const wantedBoxId = wantedOnly && isGroupCollection ? collectionId : undefined;
  const sortedCards = wantedBoxId
    ? activeSortedCards.filter((printing) =>
        dataView === "cards"
          ? boxWants.wantsCard(wantedBoxId, printing.cardId)
          : boxWants.fulfillable(wantedBoxId, printing.printingId) > 0,
      )
    : activeSortedCards;
  const printingsByCardId = showLibrary ? catalogPrintingsByCardId : collectionPrintingsByCardId;
  // The detail-pane picker lists every printing of the clicked card regardless
  // of the grid's other filters, scoped only by language.
  const detailPanePrintingsByCardId = filterPrintingsByLanguages(
    catalogAllPrintingsByCardId,
    filters.languages,
  );
  const totalUniqueCards = showLibrary ? catalogTotalUniqueCards : collectionTotalUniqueCards;
  const setDisplayLabel = showLibrary ? catalogSetDisplayLabel : collectionSetDisplayLabel;
  const searchAlternatives = showLibrary ? catalogSearchAlternatives : collectionSearchAlternatives;
  const ownedCountBound = showLibrary
    ? maxOwnedCount(
        allPrintings,
        ownedCountByPrinting ?? {},
        dataView === "printings" ? "printing" : "card",
      )
    : collectionOwnedCountMax;

  // The empty initial value lets the first commit paint the page shell before
  // the tiles render, so a navigation into the grid swaps pages immediately.
  const deferredSortedCards = useDeferredValue(sortedCards, EMPTY_SORTED_CARDS);
  // 150ms debounce: without it, the grid flashes grayed out on every +/- click.
  const stalePending = deferredSortedCards !== sortedCards;
  const mountPending = stalePending && deferredSortedCards === EMPTY_SORTED_CARDS;
  const [isGridStale, setIsGridStale] = useState(false);
  if (!stalePending && isGridStale) {
    setIsGridStale(false);
  }
  useEffect(() => {
    if (!stalePending) {
      return;
    }
    const timer = globalThis.setTimeout(() => setIsGridStale(true), 150);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [stalePending]);

  return {
    dataView,
    currentCollection,
    isGroupCollection,
    wantedFilterActive: wantedBoxId !== undefined,
    tileGroupBy,
    availableFilters,
    availableLanguages,
    filterCounts,
    sortedCards,
    printingsByCardId,
    detailPanePrintingsByCardId,
    totalUniqueCards,
    ownedUniqueCards: collectionTotalUniqueCards,
    setDisplayLabel,
    searchAlternatives,
    ownedCountBound,
    selectableCopyIds,
    stacks,
    allStacks,
    totalCopies,
    collectionIdByCopyId,
    stackByPrintingId,
    copiesReady,
    catalogPrintingsByCardId,
    catalogPriceRangeByCardId,
    deferredSortedCards,
    isGridStale: isGridStale || mountPending,
    ownedCountByPrinting,
  };
}

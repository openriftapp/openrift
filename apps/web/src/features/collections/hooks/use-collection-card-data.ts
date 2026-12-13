import { cardMatchContext, filterCards } from "@openrift/shared/filters";
import { getAvailableFilters } from "@openrift/shared/filters-available";
import { computeFilterCounts } from "@openrift/shared/filters-counts";
import { sortCards } from "@openrift/shared/filters-sort";
import { sortByLanguageAndCanonicalRank } from "@openrift/shared/printing-select";
import { countPrintings, sideKey, uniquePrintings } from "@openrift/shared/printing-side";
import type { SearchCopy } from "@openrift/shared/search-query/evaluate";
import { searchPredicate, searchUsesCopyKeys } from "@openrift/shared/search-query/evaluate";
import type { SearchOrder } from "@openrift/shared/search-query/keys";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { DistributionChannel, Printing } from "@openrift/shared/types/catalog";
import type { Marketplace } from "@openrift/shared/types/pricing";
import type { CardFilters, GroupByField, SortOption } from "@openrift/shared/types/search";
import { EMPTY_CARD_FILTERS } from "@openrift/shared/types/search";
import { WellKnown } from "@openrift/shared/well-known";
import { useDeferredValue } from "react";

import { EMPTY_FILTER_COUNTS } from "@/features/cards/hooks/use-card-data";
import { useCardSearchContext } from "@/features/cards/hooks/use-card-search-context";
import { useTagGroupResolvers } from "@/features/cards/hooks/use-tag-group-resolvers";
import { buildSortCardsOptions, computePriceRanges } from "@/features/cards/lib/card-price-sort";
import { dedupeToCardsViewTiles } from "@/features/cards/lib/card-tiles";
import { findSearchAlternatives } from "@/features/cards/lib/search-alternative";
import type { OwnedBucket } from "@/features/cards/lib/search-schemas";
import { useStackedCopies } from "@/features/collections/hooks/use-stacked-copies";
import type { CopyFacets } from "@/features/collections/lib/copy-facets";
import {
  availableCopyFilters,
  copyFacetsActive,
  matchesCopyFacets,
  narrowStacks,
} from "@/features/collections/lib/copy-facets";
import {
  applyOwnedBucketFilter,
  applyOwnedCountFilter,
  maxOwnedCount,
} from "@/features/collections/lib/owned-bucket";
import { stackSides } from "@/features/collections/lib/stacked-entry";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { useConditionList, useEnumOrders } from "@/hooks/use-enums";
import type { GroupInfo } from "@/lib/card-group-types";

interface UseCollectionCardDataParams {
  collectionId?: string;
  filters: CardFilters;
  sortBy: SortOption | SearchOrder;
  sortDir: "asc" | "desc";
  view: "cards" | "printings";
  groupBy: GroupByField;
  sets: GroupInfo[];
  favoriteMarketplace: Marketplace;
  prices: PriceLookup;
  languageOrder?: string[];
  channels?: readonly DistributionChannel[];
  /** Counts are scoped to this collection, not aggregated across every collection the user owns. */
  ownedFilter?: readonly OwnedBucket[];
  ownedCountMin?: number | null;
  ownedCountMax?: number | null;
  /**
   * Per-cardId personal playset total across every variant the viewer owns,
   * used for group-owned "bulk box" collections in place of this collection's
   * own copy counts. Card-keyed because a full playset is a card-level notion.
   */
  ownedCardTotalOverride?: Record<string, number>;
  copyFacets?: CopyFacets;
  narrowCopies?: boolean;
  countsEnabled?: boolean;
}

const NO_COPY_FACETS: CopyFacets = { conditions: [], altered: null, graded: null };
const NO_COPIES: readonly SearchCopy[] = [];

/**
 * Bridges useStackedCopies with the shared filter/sort pipeline so collection
 * cards can be filtered, sorted, and displayed with the same infrastructure as
 * the full catalog browser.
 */
export function useCollectionCardData({
  collectionId,
  filters,
  sortBy,
  sortDir,
  view,
  groupBy,
  sets,
  favoriteMarketplace,
  prices,
  languageOrder,
  channels,
  ownedFilter,
  ownedCountMin,
  ownedCountMax,
  ownedCardTotalOverride,
  copyFacets = NO_COPY_FACETS,
  narrowCopies = true,
  countsEnabled = true,
}: UseCollectionCardDataParams) {
  "use memo";
  const {
    stacks: allStacks,
    totalCopies,
    collectionIdByCopyId,
    copyById,
    isReady,
  } = useStackedCopies(collectionId);
  const { orders } = useEnumOrders();
  const conditionOrder = useConditionList().map((row) => row.slug);
  const { tagGroup, customTagGroup } = useTagGroupResolvers();
  const defaultEffectiveLanguageOrder = useEffectiveLanguageOrder();

  // Deferred inputs for the facet counts only, so a filter change doesn't
  // block the grid; pinned to constants when counts are disabled entirely.
  const deferredFilters = useDeferredValue(countsEnabled ? filters : EMPTY_CARD_FILTERS);
  const deferredOwnedFilter = useDeferredValue(countsEnabled ? ownedFilter : undefined);
  const deferredOwnedCountMin = useDeferredValue(countsEnabled ? ownedCountMin : null);
  const deferredOwnedCountMax = useDeferredValue(countsEnabled ? ownedCountMax : null);

  const allCollectionPrintings = allStacks.flatMap((stack) => stackSides(stack));
  const setSlugToName = new Map(sets.map((set) => [set.slug, set.name]));
  const setDisplayLabel = (slug: string) => setSlugToName.get(slug) ?? slug;

  const getPrice = (p: Printing) => prices.get(p.printingId, favoriteMarketplace);

  // `languageOrder` prop wins (collection UIs can narrow further); otherwise
  // fall back to the user's display-store pref, otherwise the DB default.
  const effectiveLanguageOrder =
    languageOrder && languageOrder.length > 0 ? languageOrder : defaultEffectiveLanguageOrder;

  const availableFilters = getAvailableFilters(allCollectionPrintings, {
    orders,
    getPrice,
    channels,
  });
  availableFilters.copies = availableCopyFilters(
    allStacks.flatMap((stack) => stack.copyIds.flatMap((id) => copyById.get(id) ?? [])),
    conditionOrder,
  );
  availableFilters.supplementalSets = new Set(
    sets.filter((s) => s.setType === WellKnown.setType.SUPPLEMENTAL).map((s) => s.slug),
  );

  // Unioned with the active language filter (not just owned printings): a
  // collection holding only non-preferred languages would otherwise filter to
  // an empty grid with the Language control hidden behind its length > 1 gate.
  const availableLanguages = [
    ...new Set([
      ...allCollectionPrintings.map((p) => p.language),
      ...filters.languages,
      ...filters.languagesExclude,
    ]),
  ];

  const countByPrintingId: Record<string, number> = {};
  for (const stack of allStacks) {
    countByPrintingId[stack.printingId] = stack.copyIds.length;
  }
  const getOwnedCount = (p: Printing) => countByPrintingId[p.printingId];
  const searchContext = useCardSearchContext({
    getPrice,
    priceLookup: prices,
    getOwnedCount,
    conditionOrder,
  });

  const queryReadsCopies = searchUsesCopyKeys(filters.search);
  let stacks = allStacks;
  if (narrowCopies && (queryReadsCopies || copyFacetsActive(copyFacets))) {
    const matchesQuery = searchPredicate(filters.search, searchContext.vocabulary);
    const matchContext = cardMatchContext(allCollectionPrintings, filters, searchContext);
    stacks = narrowStacks(
      allStacks,
      copyById,
      (copy, stack) =>
        matchesCopyFacets(copy, copyFacets) &&
        (!queryReadsCopies ||
          stackSides(stack).some((side) => matchesQuery(side, { ...matchContext, copy }))),
    );
  }
  const copiesByPrintingId = new Map(
    stacks.map((stack) => [
      stack.printingId,
      stack.copyIds.flatMap((id) => copyById.get(id) ?? []),
    ]),
  );
  const filterOptions = {
    ...searchContext,
    getCopies: (p: Printing) => copiesByPrintingId.get(p.printingId) ?? NO_COPIES,
  };
  const collectionPrintings = stacks.flatMap((stack) => stackSides(stack));

  // Pre-sort by (languageRank, canonicalRank) so the dedup/group below can be
  // first-occurrence and still pick the user-preferred printing per card.
  const canonicallyOrderedCollection = sortByLanguageAndCanonicalRank(
    collectionPrintings,
    effectiveLanguageOrder,
  );

  // `ownedCardTotalOverride` assigns each box printing its card's full personal
  // playset and buckets per-printing, so a card stocked in several variants
  // isn't double-counted by card-mode aggregation.
  let ownedFilterCounts: Record<string, number>;
  let ownedFilterBucketBy: "card" | "printing";
  if (ownedCardTotalOverride) {
    ownedFilterCounts = {};
    // Keyed per side, so each card of a double-sided printing is judged on its own total.
    for (const printing of collectionPrintings) {
      ownedFilterCounts[sideKey(printing)] = ownedCardTotalOverride[printing.cardId] ?? 0;
    }
    ownedFilterBucketBy = "printing";
  } else {
    ownedFilterCounts = countByPrintingId;
    ownedFilterBucketBy = "card";
  }
  /** Must run before the Copies slider's upper bound is computed. */
  const narrowByOwnedBucket = (cards: Printing[]) =>
    ownedFilter && ownedFilter.length > 0
      ? applyOwnedBucketFilter(cards, ownedFilter, ownedFilterCounts, ownedFilterBucketBy)
      : cards;
  const narrowByOwnedCount = (cards: Printing[]) =>
    (ownedCountMin ?? null) !== null || (ownedCountMax ?? null) !== null
      ? applyOwnedCountFilter(
          cards,
          ownedCountMin ?? null,
          ownedCountMax ?? null,
          ownedFilterCounts,
          ownedFilterBucketBy,
        )
      : cards;
  const bucketedCards = narrowByOwnedBucket(
    filterCards(canonicallyOrderedCollection, filters, filterOptions),
  );
  const ownedCountUpperBound = maxOwnedCount(bucketedCards, ownedFilterCounts, ownedFilterBucketBy);
  const filteredCards = narrowByOwnedCount(bucketedCards);
  const searchAlternatives = findSearchAlternatives(filters.search, filteredCards, (search) =>
    narrowByOwnedCount(
      narrowByOwnedBucket(
        filterCards(canonicallyOrderedCollection, { ...filters, search }, filterOptions),
      ),
    ),
  );

  // Narrow the counting universe by the owned filters before computeFilterCounts
  // does leave-one-out over the remaining dimensions.
  let universeForCounts = collectionPrintings;
  if (deferredOwnedFilter && deferredOwnedFilter.length > 0) {
    universeForCounts = applyOwnedBucketFilter(
      universeForCounts,
      deferredOwnedFilter,
      ownedFilterCounts,
      ownedFilterBucketBy,
    );
  }
  if ((deferredOwnedCountMin ?? null) !== null || (deferredOwnedCountMax ?? null) !== null) {
    universeForCounts = applyOwnedCountFilter(
      universeForCounts,
      deferredOwnedCountMin ?? null,
      deferredOwnedCountMax ?? null,
      ownedFilterCounts,
      ownedFilterBucketBy,
    );
  }
  const filterCounts = countsEnabled
    ? computeFilterCounts(universeForCounts, deferredFilters, {
        ...filterOptions,
        searchablePrintings: filterOptions.searchablePrintings ?? collectionPrintings,
        countBy: view === "cards" ? "card" : "printing",
        tagGroup,
        customTagGroup,
      })
    : EMPTY_FILTER_COUNTS;

  const displayCards =
    view === "cards" ? dedupeToCardsViewTiles(filteredCards, groupBy) : filteredCards;

  const printingsByCardId = Map.groupBy(canonicallyOrderedCollection, (p) => p.cardId);

  const priceRangeByCardId =
    view === "cards" ? computePriceRanges(printingsByCardId, prices, favoriteMarketplace) : null;

  const sortOptions = buildSortCardsOptions({
    sortBy,
    sortDir,
    sets,
    getPrice,
    rarityOrder: orders.rarities,
    prices,
    priceRangeByCardId,
  });
  const sortedCards = sortCards(displayCards, sortBy, sortOptions);

  const stackByPrintingId = new Map(stacks.map((stack) => [stack.printingId, stack]));

  // Must come from `filteredCards`, not `sortedCards`: cards view dedupes to
  // one representative printing per tile, but selecting a tile grabs every
  // printing's copies, so "select all" needs every printing too.
  const selectableCopyIds = uniquePrintings(filteredCards).flatMap(
    (printing) => stackByPrintingId.get(printing.printingId)?.copyIds ?? [],
  );

  const totalUniqueCards =
    view === "cards"
      ? new Set(allCollectionPrintings.map((p) => p.cardId)).size
      : countPrintings(allCollectionPrintings);

  return {
    availableFilters,
    availableLanguages,
    filterCounts,
    sortedCards,
    selectableCopyIds,
    printingsByCardId,
    priceRangeByCardId,
    stacks,
    allStacks,
    totalCopies,
    collectionIdByCopyId,
    stackByPrintingId,
    totalUniqueCards,
    ownedCountMax: ownedCountUpperBound,
    setDisplayLabel,
    isReady,
    searchAlternatives,
  };
}

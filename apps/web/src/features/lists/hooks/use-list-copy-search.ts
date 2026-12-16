import { cardMatchContext } from "@openrift/shared/filters";
import type { CardSearchContext } from "@openrift/shared/filters-shared";
import { searchPredicate, searchUsesCopyKeys } from "@openrift/shared/search-query/evaluate";
import type { ListEntryDetailResponse, ListKind } from "@openrift/shared/types/api/list";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { Printing } from "@openrift/shared/types/catalog";
import type { CardFilters } from "@openrift/shared/types/search";

import { useCardSearchContext } from "@/features/cards/hooks/use-card-search-context";
import { useCards } from "@/features/cards/hooks/use-cards";
import {
  ownedCopySearch,
  useConditionOrder,
  useViewerCopies,
} from "@/features/collections/hooks/use-owned-copy-search";
import { NO_SEARCH_COPIES } from "@/features/collections/lib/copy-facets";
import { narrowCopyEntries, personalCopiesByCard } from "@/features/lists/lib/list-copy-search";
import { printingSides } from "@/features/lists/lib/list-entries";

type CopySearch = Pick<CardSearchContext, "getCopies" | "conditionOrder">;

interface ListCopySearch {
  entries: readonly ListEntryDetailResponse[];
  list?: CopySearch;
  personal?: CopySearch;
}

/** `list` feeds the list's grid, `personal` the catalog beside it. */
export function useListCopySearch({
  kind,
  entries,
  filters,
  getPrice,
  priceLookup,
  getOwnedCount,
}: {
  kind: ListKind;
  entries: readonly ListEntryDetailResponse[];
  filters: CardFilters;
  getPrice: (printing: Printing) => number | undefined;
  priceLookup?: PriceLookup;
  getOwnedCount?: (printing: Printing) => number | undefined;
}): ListCopySearch {
  "use memo";
  const copies = useViewerCopies(searchUsesCopyKeys(filters.search));
  const conditionOrder = useConditionOrder();
  const { printingsById, sidesByPrinting } = useCards();
  const searchContext = useCardSearchContext({
    getPrice,
    priceLookup,
    getOwnedCount,
    conditionOrder,
  });

  if (!copies) {
    return { entries };
  }
  const sidesOf = (entry: { printingId: string }): readonly Printing[] => {
    const printing = printingsById[entry.printingId];
    return printing ? printingSides(printing, sidesByPrinting) : [];
  };
  const personal = ownedCopySearch(copies, conditionOrder);
  if (kind === "printing") {
    return { entries, list: personal, personal };
  }
  if (kind === "card") {
    const byCard = personalCopiesByCard(copies, sidesOf);
    return {
      entries,
      list: {
        getCopies: (printing) => byCard.get(printing.cardId) ?? NO_SEARCH_COPIES,
        conditionOrder,
      },
      personal,
    };
  }

  const matchesQuery = searchPredicate(filters.search, searchContext.vocabulary);
  const matchContext = cardMatchContext(
    entries.flatMap((entry) => (entry.kind === "copy" ? sidesOf(entry) : [])),
    filters,
    searchContext,
  );
  const narrowed = narrowCopyEntries(
    entries,
    new Map(copies.map((copy) => [copy.id, copy])),
    sidesOf,
    (side, copy) => matchesQuery(side, { ...matchContext, copy }),
  );
  return {
    entries: narrowed.entries,
    list: {
      getCopies: (printing) =>
        narrowed.copiesByPrinting.get(printing.printingId) ?? NO_SEARCH_COPIES,
      conditionOrder,
    },
    personal,
  };
}

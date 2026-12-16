import type { AvailableFilters } from "@openrift/shared/filters-available";
import type { FilterCounts } from "@openrift/shared/filters-counts";
import type { SearchKeyId } from "@openrift/shared/search-query/keys";
import { createContext, use } from "react";

import type { SearchAlternative } from "@/features/cards/lib/search-alternative";

export interface CardBrowserFilterMeta {
  availableFilters: AvailableFilters;
  availableLanguages?: string[];
  filterCounts?: FilterCounts;
  setDisplayLabel?: (slug: string) => string;
  hiddenSections?: ReadonlySet<string>;
  visibleCustomTagCategories?: ReadonlySet<string>;
  ownedCountMax?: number;
  entrySourceAvailable?: boolean;
  ownedBucketsHidden?: boolean;
  searchAlternatives?: readonly SearchAlternative[];
  unsupportedSearchKeys?: readonly SearchKeyId[];
}

export interface CardBrowserFilterContextValue extends CardBrowserFilterMeta {
  topLevelUnits: ReadonlySet<string>;
}

export const FilterMetaContext = createContext<CardBrowserFilterContextValue | null>(null);

/** Non-throwing variant for components that may render outside a card-browser surface. */
export function useFilterMetaOptional(): CardBrowserFilterContextValue | null {
  return use(FilterMetaContext);
}

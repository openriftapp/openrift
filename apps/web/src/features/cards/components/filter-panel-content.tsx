import type { AvailableFilters } from "@openrift/shared/filters-available";
import type { FilterCounts } from "@openrift/shared/filters-counts";
import type { ReactNode } from "react";

import { Disclosure } from "@/components/disclosure";
import { FilterBadgeSections } from "@/features/cards/components/filter-badge-sections";
import { FilterChipSections } from "@/features/cards/components/filter-chip-sections";
import { FilterRangeSections } from "@/features/cards/components/filter-range-sections";
import { useOfferedFilterState } from "@/features/cards/hooks/use-filter-dimensions";
import { useFilterMetaOptional } from "@/features/cards/lib/filter-meta-context";
import {
  DEFAULT_TOP_LEVEL_UNITS,
  getApplicablePlacementUnits,
} from "@/features/cards/lib/filter-sections";
import { useCustomTagList } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

export interface FilterPanelContentProps {
  availableFilters: AvailableFilters;
  availableLanguages?: string[];
  setDisplayLabel?: (code: string) => string;
  hiddenSections?: ReadonlySet<string>;
  /** Restricts the Custom Tags section to specific categories. Omit to show every category with tags. */
  visibleCustomTagCategories?: ReadonlySet<string>;
  /** Override selected values for array filters (e.g. zone presets in the deck builder). */
  filterOverrides?: Partial<Record<string, string[]>>;
  /** Per-dimension faceted counts. Omit to fall back to plain unfaceted badges. */
  filterCounts?: FilterCounts;
  /** Upper bound for the "Copies" slider. Omit or pass 0 to hide it. */
  ownedCountMax?: number;
  /** Units in this set render in the main panel body; the rest go in the "More filters" fold. */
  topLevelUnits?: ReadonlySet<string>;
}

function useFilterUnitPartition({
  availableFilters,
  availableLanguages,
  hiddenSections,
  visibleCustomTagCategories,
  topLevelUnits,
}: Pick<
  FilterPanelContentProps,
  | "availableFilters"
  | "availableLanguages"
  | "hiddenSections"
  | "visibleCustomTagCategories"
  | "topLevelUnits"
>): {
  topUnits: ReadonlySet<string>;
  moreUnits: ReadonlySet<string>;
  moreHasContent: boolean;
} {
  const { byCategory } = useCustomTagList();
  const customTagCategoryCount = [...byCategory.keys()].filter((category) =>
    visibleCustomTagCategories === undefined ? true : visibleCustomTagCategories.has(category),
  ).length;
  const meta = useFilterMetaOptional();
  const activeState = useOfferedFilterState();
  const topUnits = topLevelUnits ?? DEFAULT_TOP_LEVEL_UNITS;
  const applicable = getApplicablePlacementUnits({
    availableFilters,
    availableLanguages,
    surfaceHiddenSections: hiddenSections,
    customTagCategoryCount,
    ownedCountMax: meta?.ownedCountMax,
    entrySourceAvailable: meta?.entrySourceAvailable,
    ownedBucketsHidden: meta?.ownedBucketsHidden,
    activeState,
  });
  const moreUnits = new Set(applicable.map((unit) => unit.key).filter((key) => !topUnits.has(key)));
  return { topUnits, moreUnits, moreHasContent: moreUnits.size > 0 };
}

export function FilterPanelContent({
  availableFilters,
  availableLanguages,
  setDisplayLabel,
  hiddenSections,
  visibleCustomTagCategories,
  filterOverrides,
  filterCounts,
  ownedCountMax,
  topLevelUnits,
}: FilterPanelContentProps) {
  const { topUnits, moreUnits, moreHasContent } = useFilterUnitPartition({
    availableFilters,
    availableLanguages,
    hiddenSections,
    visibleCustomTagCategories,
    topLevelUnits,
  });
  const shared = {
    availableFilters,
    availableLanguages,
    setDisplayLabel,
    hiddenSections,
    visibleCustomTagCategories,
    filterOverrides,
    filterCounts,
  };
  return (
    <>
      <FilterBadgeSections {...shared} units={topUnits} />
      <FilterChipSections {...shared} units={topUnits} />
      <FilterRangeSections
        availableFilters={availableFilters}
        filterCounts={filterCounts}
        hiddenSections={hiddenSections}
        ownedCountMax={ownedCountMax}
        units={topUnits}
      />
      {moreHasContent && (
        <MoreFiltersFold>
          <FilterBadgeSections {...shared} units={moreUnits} />
          <FilterChipSections {...shared} units={moreUnits} />
          <FilterRangeSections
            availableFilters={availableFilters}
            filterCounts={filterCounts}
            hiddenSections={hiddenSections}
            ownedCountMax={ownedCountMax}
            units={moreUnits}
          />
        </MoreFiltersFold>
      )}
    </>
  );
}

function MoreFiltersFold({ children }: { children: ReactNode }) {
  return (
    <Disclosure
      variant="plain"
      title={m.cards_more_filters()}
      contentClassName="flex flex-col gap-3 pt-3"
    >
      {children}
    </Disclosure>
  );
}

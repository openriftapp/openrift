import type { AvailableCopyFilters } from "@openrift/shared/filters-available";
import type { SearchCopy } from "@openrift/shared/search-query/evaluate";

import type { StackedEntry } from "@/features/collections/lib/stacked-entry";

export const NO_SEARCH_COPIES: readonly SearchCopy[] = [];

export interface CopyFacets {
  conditions: readonly string[];
  altered: boolean | null;
  proxy?: boolean | null;
  graded: boolean | null;
}

export function copyFacetsActive(facets: CopyFacets): boolean {
  return (
    facets.conditions.length > 0 ||
    facets.altered !== null ||
    (facets.proxy !== undefined && facets.proxy !== null) ||
    facets.graded !== null
  );
}

export function matchesCopyFacets(copy: SearchCopy, facets: CopyFacets): boolean {
  return (
    (facets.conditions.length === 0 ||
      (copy.condition !== null && facets.conditions.includes(copy.condition))) &&
    (facets.altered === null || facets.altered === copy.isAltered) &&
    (facets.proxy === undefined ||
      facets.proxy === null ||
      facets.proxy === (copy.isProxy === true)) &&
    (facets.graded === null || facets.graded === (copy.grader !== null))
  );
}

/** Conditions come out in `conditionOrder`, best first. */
export function availableCopyFilters(
  copies: Iterable<SearchCopy>,
  conditionOrder: readonly string[],
): AvailableCopyFilters {
  const conditions = new Set<string>();
  let hasAltered = false;
  let hasProxy = false;
  let hasGraded = false;
  for (const copy of copies) {
    if (copy.condition !== null) {
      conditions.add(copy.condition);
    }
    hasAltered ||= copy.isAltered;
    hasProxy ||= copy.isProxy === true;
    hasGraded ||= copy.grader !== null;
  }
  return {
    conditions: conditionOrder.filter((slug) => conditions.has(slug)),
    hasAltered,
    ...(hasProxy ? { hasProxy: true } : {}),
    hasGraded,
  };
}

export function narrowStacks(
  stacks: readonly StackedEntry[],
  copyById: ReadonlyMap<string, SearchCopy>,
  keep: (copy: SearchCopy, stack: StackedEntry) => boolean,
): StackedEntry[] {
  return stacks.flatMap((stack) => {
    const copyIds = stack.copyIds.filter((id) => {
      const copy = copyById.get(id);
      return copy !== undefined && keep(copy, stack);
    });
    if (copyIds.length === 0) {
      return [];
    }
    return [copyIds.length === stack.copyIds.length ? stack : { ...stack, copyIds }];
  });
}

export function personalCopiesByPrinting<
  Copy extends { printingId: string; groupId: string | null },
>(copies: readonly Copy[]): Map<string, Copy[]> {
  return Map.groupBy(
    copies.filter((copy) => copy.groupId === null),
    (copy) => copy.printingId,
  );
}

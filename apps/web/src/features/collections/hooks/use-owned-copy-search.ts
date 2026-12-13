import type { CardSearchContext } from "@openrift/shared/filters-shared";
import type { SearchCopy } from "@openrift/shared/search-query/evaluate";
import type { Printing } from "@openrift/shared/types/catalog";
import { useLiveQuery } from "@tanstack/react-db";

import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import { personalCopiesByPrinting } from "@/features/collections/lib/copy-facets";
import { useConditionList } from "@/hooks/use-enums";

const NO_COPIES: readonly SearchCopy[] = [];

/** The viewer's personal copies for copy keys in a search; undefined while `enabled` is false. */
export function useOwnedCopySearch(
  enabled: boolean,
): Pick<CardSearchContext, "getCopies" | "conditionOrder"> | undefined {
  const copiesCollection = useCopiesCollection();
  const conditions = useConditionList();
  const { data: copies } = useLiveQuery({
    query: (q) => (enabled && copiesCollection ? q.from({ copy: copiesCollection }) : null),
  });
  if (!enabled || !copies) {
    return undefined;
  }
  const byPrinting = personalCopiesByPrinting(copies);
  return {
    getCopies: (printing: Printing) => byPrinting.get(printing.printingId) ?? NO_COPIES,
    conditionOrder: conditions.map((row) => row.slug),
  };
}

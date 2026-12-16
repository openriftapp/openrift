import type { CardSearchContext } from "@openrift/shared/filters-shared";
import type { CopyResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import { useLiveQuery } from "@tanstack/react-db";

import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import { NO_SEARCH_COPIES, personalCopiesByPrinting } from "@/features/collections/lib/copy-facets";
import { useConditionList } from "@/hooks/use-enums";

export function useViewerCopies(enabled: boolean): readonly CopyResponse[] | undefined {
  const copiesCollection = useCopiesCollection();
  const { data: copies, isReady } = useLiveQuery({
    query: (q) => (enabled && copiesCollection ? q.from({ copy: copiesCollection }) : null),
  });
  return enabled && isReady ? copies : undefined;
}

export function useConditionOrder(): string[] {
  return useConditionList().map((row) => row.slug);
}

export function ownedCopySearch(
  copies: readonly CopyResponse[],
  conditionOrder: readonly string[],
): Pick<CardSearchContext, "getCopies" | "conditionOrder"> {
  const byPrinting = personalCopiesByPrinting(copies);
  return {
    getCopies: (printing: Printing) => byPrinting.get(printing.printingId) ?? NO_SEARCH_COPIES,
    conditionOrder,
  };
}

/** The viewer's personal copies for copy keys in a search; undefined while `enabled` is false. */
export function useOwnedCopySearch(
  enabled: boolean,
): Pick<CardSearchContext, "getCopies" | "conditionOrder"> | undefined {
  const copies = useViewerCopies(enabled);
  const conditionOrder = useConditionOrder();
  return copies ? ownedCopySearch(copies, conditionOrder) : undefined;
}

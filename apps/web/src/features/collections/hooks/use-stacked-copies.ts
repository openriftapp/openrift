import { sortCards } from "@openrift/shared/filters-sort";
import { indexByPrinting } from "@openrift/shared/printing-side";
import type { SetOrderInfo } from "@openrift/shared/set-order";
import type { CopyResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";

import { useCards } from "@/features/cards/hooks/use-cards";
import { useCopies } from "@/features/collections/hooks/use-copies";
import type { StackedEntry } from "@/features/collections/lib/stacked-entry";

interface UseStackedCopiesResult {
  stacks: StackedEntry[];
  totalCopies: number;
  /** Covers every fetched copy, including ones excluded from `stacks`. */
  collectionIdByCopyId: ReadonlyMap<string, string>;
  copyById: ReadonlyMap<string, CopyResponse>;
  isReady: boolean;
}

/**
 * When `collectionId` is undefined, excludes copies held in a friend-group
 * collection; those belong to the group, not the viewer's personal count.
 */
export function buildStacks(
  copies: readonly CopyResponse[],
  printingById: ReadonlyMap<string, Printing>,
  sets: readonly SetOrderInfo[],
  collectionId?: string,
  sidesByPrinting?: ReadonlyMap<string, Printing[]>,
): StackedEntry[] {
  const personalOnly = collectionId === undefined;
  const stacks: StackedEntry[] = [];
  const stackMap = new Map<string, StackedEntry>();
  for (const copy of copies) {
    if (personalOnly && copy.groupId !== null) {
      continue;
    }
    const printing = printingById.get(copy.printingId);
    if (!printing) {
      continue;
    }
    const existing = stackMap.get(copy.printingId);
    if (existing) {
      existing.copyIds.push(copy.id);
    } else {
      const sides = sidesByPrinting?.get(copy.printingId);
      const entry: StackedEntry = {
        printingId: copy.printingId,
        printing,
        ...(sides && sides.length > 1 ? { sides } : {}),
        copyIds: [copy.id],
      };
      stackMap.set(copy.printingId, entry);
      stacks.push(entry);
    }
  }

  const sortedCards = sortCards(
    stacks.map((stack) => stack.printing),
    "id",
    { sets },
  );
  const stackByPrintingId = new Map(stacks.map((stack) => [stack.printingId, stack]));
  return sortedCards
    .map((card) => stackByPrintingId.get(card.printingId))
    .filter((stack): stack is StackedEntry => stack !== undefined);
}

export function useStackedCopies(collectionId?: string): UseStackedCopiesResult {
  const { data: copies, isReady } = useCopies(collectionId);
  const { allPrintings, sets, sidesByPrinting } = useCards();

  const printingById = indexByPrinting(allPrintings);

  const sortedStacks = buildStacks(copies, printingById, sets, collectionId, sidesByPrinting);
  const totalCopies = sortedStacks.reduce((sum, stack) => sum + stack.copyIds.length, 0);
  const collectionIdByCopyId = new Map(copies.map((copy) => [copy.id, copy.collectionId]));
  const copyById = new Map(copies.map((copy) => [copy.id, copy]));

  return { stacks: sortedStacks, totalCopies, collectionIdByCopyId, copyById, isReady };
}

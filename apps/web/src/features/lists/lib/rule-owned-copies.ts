import type { OwnedCopyRow } from "@openrift/shared/list-rule-eval";
import type { CopyResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";

/** One row per card, like the server: a double-sided copy counts for the card on each side. */
function cardIdsOf(printing: Printing): string[] {
  const other = printing.pairedSide?.cardId;
  return other === undefined || other === printing.cardId
    ? [printing.cardId]
    : [printing.cardId, other];
}

/**
 * For the net-owned live preview only; the server uses real copies. The
 * evaluator only counts by printing/card, so collection/reserved are unused.
 */
export function ownedCopiesFromCounts(
  counts: Record<string, number> | undefined,
  printingsById: Record<string, Printing>,
): OwnedCopyRow[] {
  if (!counts) {
    return [];
  }
  const rows: OwnedCopyRow[] = [];
  for (const [printingId, count] of Object.entries(counts)) {
    const printing = printingsById[printingId];
    if (!printing) {
      continue;
    }
    for (let copyIndex = 0; copyIndex < count; copyIndex++) {
      for (const cardId of cardIdsOf(printing)) {
        rows.push({
          copyId: `${printingId}#${copyIndex}`,
          printingId,
          cardId,
          collectionId: "",
          reserved: false,
          condition: null,
          grader: null,
          grade: null,
          isAltered: false,
          isProxy: false,
        });
      }
    }
  }
  return rows;
}

/** Personal copies only (`groupId === null`), mirroring the server's `ownedRowsForUser`. */
export function ownedCopiesFromCopyList(
  copies: CopyResponse[],
  printingsById: Record<string, Printing>,
): OwnedCopyRow[] {
  const rows: OwnedCopyRow[] = [];
  for (const copy of copies) {
    if (copy.groupId !== null) {
      continue;
    }
    const printing = printingsById[copy.printingId];
    if (!printing) {
      continue;
    }
    for (const cardId of cardIdsOf(printing)) {
      rows.push({
        copyId: copy.id,
        printingId: copy.printingId,
        cardId,
        collectionId: copy.collectionId,
        reserved: false,
        condition: copy.condition,
        grader: copy.grader,
        grade: copy.grade,
        isAltered: copy.isAltered,
        isProxy: copy.isProxy,
      });
    }
  }
  return rows;
}

import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import type { BorrowedLender } from "@/features/groups/lib/loan-derivation";

export type LockedReason = "loan" | "trade" | "excluded" | "other";

interface Share<K> {
  key: K;
  count: number;
}

function shareOut<K>(total: number, sources: readonly Share<K>[], rest: K): Share<K>[] {
  const shares: Share<K>[] = [];
  let left = total;
  for (const source of sources) {
    const count = Math.min(left, source.count);
    if (count > 0) {
      shares.push({ key: source.key, count });
      left -= count;
    }
  }
  if (left > 0) {
    shares.push({ key: rest, count: left });
  }
  return shares;
}

export function lockedReasonShares(entry: CardOwnership): Share<LockedReason>[] {
  return shareOut<LockedReason>(
    entry.locked,
    [
      { key: "loan", count: entry.lockedLoaned },
      { key: "trade", count: entry.lockedReserved },
      { key: "excluded", count: entry.lockedExcluded },
    ],
    "other",
  );
}

/**
 * Lenders fill deck entries in deck order, so `before` copies already went to
 * earlier entries. A share keyed `null` has no lender in the loans list.
 */
export function borrowedLenderShares(
  borrowed: number,
  before: number,
  lenders: readonly BorrowedLender[],
): Share<string | null>[] {
  let skip = before;
  const remaining = lenders.map((lender) => {
    const skipped = Math.min(skip, lender.count);
    skip -= skipped;
    return { key: lender.name, count: lender.count - skipped };
  });
  return shareOut<string | null>(borrowed, remaining, null);
}

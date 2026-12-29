interface ShownCard {
  quantity: number;
  isMatch: boolean;
}

/** What matches the viewer comes first; otherwise the store's order stays. */
export function matchesFirst<T extends ShownCard>(rows: readonly T[]): T[] {
  return rows.toSorted((a, b) => Number(b.isMatch) - Number(a.isMatch));
}

export function countCards(rows: readonly ShownCard[]): number {
  return rows.reduce((sum, row) => sum + row.quantity, 0);
}

/** One card in several conditions or at several prices is one match. */
export function countMatches(
  rows: readonly (ShownCard & { printingId: string | null; cardId?: string })[],
): number {
  const matches = rows.filter((row) => row.isMatch);
  return new Set(matches.map((row) => row.cardId ?? row.printingId)).size;
}

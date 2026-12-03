export function bulkShiftLabels({
  shiftHeld,
  deckQuantity,
  remainingCount,
  maxReached,
  addLabel,
  addIcon,
}: {
  shiftHeld?: boolean;
  deckQuantity: number;
  remainingCount?: number;
  maxReached?: boolean;
  addLabel?: string;
  addIcon?: boolean;
}): { add?: string; remove?: string } {
  if (!shiftHeld) {
    return {};
  }
  const canBulkAdd =
    (!addLabel || addIcon === true) &&
    remainingCount !== undefined &&
    remainingCount > 1 &&
    !maxReached;
  return {
    add: canBulkAdd ? `+${remainingCount}` : undefined,
    remove: deckQuantity > 1 ? `-${deckQuantity}` : undefined,
  };
}

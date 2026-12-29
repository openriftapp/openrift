/** One line of a store's sell list: copies of a printing in one condition at one price. */
export interface SellLine {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
  quantity: number;
}

export interface ListedCopies extends Omit<SellLine, "quantity"> {
  /** Longest listed first. */
  copyIds: readonly string[];
}

export interface SellPlan {
  add: SellLine[];
  reprice: { copyIds: string[]; priceCents: number | null }[];
  removeCopyIds: string[];
}

function itemKey(line: Pick<SellLine, "printingId" | "condition">): string {
  return `${line.printingId}|${line.condition ?? ""}`;
}

function lineKey(line: Omit<SellLine, "quantity">): string {
  return `${itemKey(line)}|${line.priceCents ?? ""}`;
}

/** Lines for the same printing, condition and price become one. */
export function mergeSellLines(lines: readonly SellLine[]): SellLine[] {
  return [...Map.groupBy(lines, lineKey).values()].flatMap((same) => {
    const [first] = same;
    return first === undefined
      ? []
      : [{ ...first, quantity: same.reduce((sum, line) => sum + line.quantity, 0) }];
  });
}

/**
 * What turns the listed copies into the wanted lines. A copy whose price changes stays, so it
 * keeps the day it was listed; of too many copies at one price, the newest go.
 */
export function planSellReplace(
  listed: readonly ListedCopies[],
  wanted: readonly SellLine[],
): SellPlan {
  const plan: SellPlan = { add: [], reprice: [], removeCopyIds: [] };
  const wantedByItem = Map.groupBy(mergeSellLines(wanted), itemKey);
  const listedByItem = Map.groupBy(listed, itemKey);

  for (const [key, copies] of listedByItem) {
    const lines = wantedByItem.get(key) ?? [];
    const spare: string[] = [];
    const open = new Map(lines.map((line) => [lineKey(line), { ...line }]));
    for (const group of copies) {
      const line = open.get(lineKey(group));
      const kept = Math.min(line?.quantity ?? 0, group.copyIds.length);
      if (line !== undefined) {
        line.quantity -= kept;
      }
      spare.push(...group.copyIds.slice(kept));
    }
    for (const line of open.values()) {
      const copyIds = spare.splice(0, line.quantity);
      if (copyIds.length > 0) {
        plan.reprice.push({ copyIds, priceCents: line.priceCents });
      }
      if (line.quantity > copyIds.length) {
        plan.add.push({ ...line, quantity: line.quantity - copyIds.length });
      }
    }
    plan.removeCopyIds.push(...spare);
  }
  for (const [key, lines] of wantedByItem) {
    if (!listedByItem.has(key)) {
      plan.add.push(...lines);
    }
  }
  return plan;
}

/** `printingId` is null when any version will do. */
export interface BuyLine {
  cardId: string;
  printingId: string | null;
  quantity: number;
  priceCents: number | null;
}

export function buyKey(line: Pick<BuyLine, "cardId" | "printingId">): string {
  return line.printingId ?? `card:${line.cardId}`;
}

/** Lines for the same card or version become one, at the last price given. */
export function mergeBuyLines(lines: readonly BuyLine[], maxQuantity: number): BuyLine[] {
  return [...Map.groupBy(lines, buyKey).values()].flatMap((same) => {
    const [first] = same;
    return first === undefined
      ? []
      : [
          {
            ...first,
            quantity: Math.min(
              same.reduce((sum, line) => sum + line.quantity, 0),
              maxQuantity,
            ),
            priceCents: same.findLast((line) => line.priceCents !== null)?.priceCents ?? null,
          },
        ];
  });
}

import {
  STORE_CARD_QUANTITY_MAX,
  STORE_CARD_STOCK_MAX,
} from "@openrift/shared/contracts/store-cards";
import type { StoreBuyTarget, StoreImportMode } from "@openrift/shared/contracts/store-cards";
import type { SellLine } from "@openrift/shared/store-list-plan";
import {
  buyKey,
  mergeBuyLines,
  mergeSellLines,
  planSellReplace,
} from "@openrift/shared/store-list-plan";
import type { StoreBuying, StoreSelling } from "@openrift/shared/types/api/store-cards";
import { WellKnown } from "@openrift/shared/well-known";

import type { MatchedEntry } from "@/features/collections/lib/import-matcher";
import type { ImportEntry } from "@/features/collections/lib/import-parsers";
import { parsePriceInput } from "@/features/stores/lib/price-input";

export interface BuyUploadLine {
  target: StoreBuyTarget;
  quantity: number;
  priceCents: number | null;
}

/** The printing that would have more copies than a store can list, if any. */
export function overStockedPrinting(
  listed: readonly StoreSelling[],
  lines: readonly SellLine[],
  mode: StoreImportMode,
): string | undefined {
  const counts = new Map<string, number>();
  for (const row of mode === "add" ? listed : []) {
    counts.set(row.printingId, (counts.get(row.printingId) ?? 0) + row.copyIds.length);
  }
  for (const line of lines) {
    counts.set(line.printingId, (counts.get(line.printingId) ?? 0) + line.quantity);
  }
  return [...counts].find(([, count]) => count > STORE_CARD_STOCK_MAX)?.[0];
}

export interface ListChanges {
  added: number;
  changed: number;
  removed: number;
}

/** Undefined for text that is no price. A currency sign or code around the number is fine. */
export function priceFromCell(cell: string | undefined): number | null | undefined {
  const text = (cell ?? "").replaceAll(/[€$\s'’]|EUR|USD/giu, "");
  const grouped = /^(?<whole>\d{1,3}(?:[.,]\d{3})+)(?<sign>[.,])(?<cents>\d{1,2})$/u.exec(
    text,
  )?.groups;
  if (grouped === undefined) {
    return parsePriceInput(text);
  }
  const { whole = "", sign = "", cents = "" } = grouped;
  return whole.includes(sign)
    ? undefined
    : parsePriceInput(`${whole.replaceAll(/[.,]/gu, "")}.${cents}`);
}

/** A line that gives only the card's name stands for any version of it. */
export function meansAnyVersion(entry: ImportEntry): boolean {
  return (
    entry.sourceCode === "" &&
    entry.language === undefined &&
    entry.promoSlug === undefined &&
    entry.finish === WellKnown.finish.NORMAL &&
    entry.artVariant === WellKnown.artVariant.NORMAL
  );
}

export function hasUnreadCondition({ entry }: MatchedEntry): boolean {
  return (
    Boolean(entry.rawFields.Condition) &&
    entry.metadata?.condition === undefined &&
    entry.metadata?.grader === undefined
  );
}

export function sellLines(entries: readonly MatchedEntry[]): SellLine[] {
  return entries.flatMap(({ entry, resolvedPrinting }) =>
    resolvedPrinting === null || entry.metadata?.isProxy === true
      ? []
      : [
          {
            printingId: resolvedPrinting.printingId,
            condition: entry.metadata?.condition ?? null,
            priceCents: priceFromCell(entry.priceText) ?? null,
            quantity: entry.quantity,
          },
        ],
  );
}

/** `picked` holds the lines whose version someone chose by hand. */
export function buyLines(
  entries: readonly MatchedEntry[],
  picked: ReadonlySet<ImportEntry> = new Set(),
): BuyUploadLine[] {
  return entries.flatMap(({ entry, resolvedPrinting }) =>
    resolvedPrinting === null
      ? []
      : [
          {
            target:
              meansAnyVersion(entry) && !picked.has(entry)
                ? { kind: "card" as const, cardId: resolvedPrinting.cardId }
                : { kind: "printing" as const, printingId: resolvedPrinting.printingId },
            quantity: Math.min(entry.quantity, STORE_CARD_QUANTITY_MAX),
            priceCents: priceFromCell(entry.priceText) ?? null,
          },
        ],
  );
}

export function sellReplaceChanges(
  listed: readonly StoreSelling[],
  lines: readonly SellLine[],
): ListChanges {
  const plan = planSellReplace(listed, mergeSellLines(lines));
  return {
    added: plan.add.reduce((sum, line) => sum + line.quantity, 0),
    changed: plan.reprice.reduce((sum, change) => sum + change.copyIds.length, 0),
    removed: plan.removeCopyIds.length,
  };
}

export function buyReplaceChanges(
  listed: readonly StoreBuying[],
  lines: readonly BuyUploadLine[],
): ListChanges {
  const wanted = mergeBuyLines(
    lines.map(({ target, ...line }) => ({
      ...line,
      cardId: target.kind === "card" ? target.cardId : "",
      printingId: target.kind === "printing" ? target.printingId : null,
    })),
    STORE_CARD_QUANTITY_MAX,
  );
  const listedByKey = new Map(listed.map((row) => [buyKey(row), row]));
  const wantedKeys = new Set(wanted.map((line) => buyKey(line)));
  return {
    added: wanted.filter((line) => !listedByKey.has(buyKey(line))).length,
    changed: wanted.filter((line) => {
      const row = listedByKey.get(buyKey(line));
      return (
        row !== undefined && (row.quantity !== line.quantity || row.priceCents !== line.priceCents)
      );
    }).length,
    removed: [...listedByKey.keys()].filter((key) => !wantedKeys.has(key)).length,
  };
}

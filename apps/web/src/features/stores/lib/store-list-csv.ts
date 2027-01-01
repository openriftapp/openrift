import type { StoreBuying, StoreSelling } from "@openrift/shared/types/api/store-cards";
import type { StoreDemandCard } from "@openrift/shared/types/api/store-demand";
import type { Printing } from "@openrift/shared/types/catalog";

import type { OpenRiftCsvRow } from "@/features/collections/lib/csv-export";
import { writeOpenRiftCsv } from "@/features/collections/lib/csv-export";

interface Catalog {
  sidesByPrinting: ReadonlyMap<string, Printing[]>;
  printingsByCardId: ReadonlyMap<string, Printing[]>;
}

function separatorFor(decimalSign: string): string {
  return decimalSign === "," ? ";" : ",";
}

/**
 * The OpenRift format with prices. A spreadsheet opens it in columns when the separator and the
 * decimal sign are the ones of the reader's own language.
 */
function storeCsv(rows: readonly OpenRiftCsvRow[], decimalSign: string): string {
  return writeOpenRiftCsv(rows, {
    hasPrices: true,
    separator: separatorFor(decimalSign),
  });
}

function priceText(cents: number | null, decimalSign: string): string {
  return cents === null ? "" : (cents / 100).toFixed(2).replace(".", decimalSign);
}

function stackOf(printingId: string, { sidesByPrinting }: Catalog): OpenRiftCsvRow["stack"][] {
  const sides = sidesByPrinting.get(printingId)?.toSorted((a, b) => a.side - b.side) ?? [];
  const [printing] = sides;
  return printing === undefined ? [] : [{ printing, sides }];
}

/** For any version, one printing stands for the card. */
function stacksFor(
  cardId: string,
  printingId: string | null,
  catalog: Catalog,
): OpenRiftCsvRow["stack"][] {
  if (printingId !== null) {
    return stackOf(printingId, catalog);
  }
  const [anyVersion] = catalog.printingsByCardId.get(cardId) ?? [];
  return anyVersion === undefined ? [] : [{ printing: anyVersion }];
}

export function decimalSignOf(locale: string): string {
  return (
    new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")
      ?.value ?? "."
  );
}

export function sellingCsv(
  rows: readonly StoreSelling[],
  catalog: Catalog,
  decimalSign: string,
): string {
  return storeCsv(
    rows.flatMap(({ printingId, condition, copyIds, priceCents }) =>
      stackOf(printingId, catalog).map((stack) => ({
        stack,
        quantity: copyIds.length,
        copy: { condition },
        price: priceText(priceCents, decimalSign),
      })),
    ),
    decimalSign,
  );
}

export function buyingCsv(
  rows: readonly StoreBuying[],
  catalog: Catalog,
  decimalSign: string,
): string {
  return storeCsv(
    rows.flatMap(({ cardId, printingId, quantity, priceCents }) =>
      stacksFor(cardId, printingId, catalog).map((stack) => ({
        stack,
        isAnyVersion: printingId === null,
        quantity,
        price: priceText(priceCents, decimalSign),
      })),
    ),
    decimalSign,
  );
}

/** One row for each version, without names. The "Offered" list can be uploaded again with prices. */
export function demandCsv(
  rows: readonly StoreDemandCard[],
  catalog: Catalog,
  decimalSign: string,
): string {
  return writeOpenRiftCsv(
    rows.flatMap(({ cardId, versions }) =>
      versions.flatMap(({ printingId, players, copies }) =>
        stacksFor(cardId, printingId, catalog).map((stack) => ({
          stack,
          isAnyVersion: printingId === null,
          quantity: copies,
          players,
        })),
      ),
    ),
    { hasPlayers: true, separator: separatorFor(decimalSign) },
  );
}

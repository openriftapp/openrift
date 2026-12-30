import type { StoreBuying, StoreSelling } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";

import type { OpenRiftCsvRow } from "@/features/collections/lib/csv-export";
import { writeOpenRiftCsv } from "@/features/collections/lib/csv-export";

interface Catalog {
  sidesByPrinting: ReadonlyMap<string, Printing[]>;
  printingsByCardId: ReadonlyMap<string, Printing[]>;
}

/**
 * The OpenRift format with prices. A spreadsheet opens it in columns when the separator and the
 * decimal sign are the ones of the reader's own language.
 */
function storeCsv(rows: readonly OpenRiftCsvRow[], decimalSign: string): string {
  return writeOpenRiftCsv(rows, {
    hasPrices: true,
    separator: decimalSign === "," ? ";" : ",",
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
    rows.flatMap(({ cardId, printingId, quantity, priceCents }) => {
      const [anyVersion] = catalog.printingsByCardId.get(cardId) ?? [];
      const anyStacks = anyVersion === undefined ? [] : [{ printing: anyVersion }];
      const stacks = printingId === null ? anyStacks : stackOf(printingId, catalog);
      return stacks.map((stack) => ({
        stack,
        isAnyVersion: printingId === null,
        quantity,
        price: priceText(priceCents, decimalSign),
      }));
    }),
    decimalSign,
  );
}

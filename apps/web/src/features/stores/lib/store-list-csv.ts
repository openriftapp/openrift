import { legendDisplayName } from "@openrift/shared/card-name";
import { straightenApostrophes } from "@openrift/shared/strings";
import type { StoreBuying, StoreSelling } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";

const HEADERS = [
  "Card ID",
  "Card Name",
  "Finish",
  "Art Variant",
  "Overnumbered",
  "Promo",
  "Language",
  "Condition",
  "Quantity",
  "Price",
  "OpenRift ID",
];

interface Line {
  printing: Printing | undefined;
  isAnyVersion?: boolean;
  condition?: string | null;
  quantity: number;
  priceCents: number | null;
}

/**
 * The columns the upload reads. A spreadsheet opens it in columns when the separator and the
 * decimal sign are the ones of the reader's own language.
 */
function toCsv(lines: readonly Line[], decimalSign: string): string {
  const separator = decimalSign === "," ? ";" : ",";
  const rows = lines.flatMap(({ printing, isAnyVersion, condition, quantity, priceCents }) =>
    printing === undefined
      ? []
      : [
          [
            isAnyVersion ? "" : printing.shortCode,
            straightenApostrophes(legendDisplayName(printing.card)),
            ...(isAnyVersion
              ? ["", "", "", "", ""]
              : [
                  printing.finish,
                  printing.artVariant,
                  printing.isOvernumbered ? "Yes" : "",
                  printing.markers.map((marker) => marker.slug).join("+"),
                  printing.language,
                ]),
            condition ?? "",
            String(quantity),
            priceCents === null ? "" : (priceCents / 100).toFixed(2).replace(".", decimalSign),
            isAnyVersion ? "" : printing.printingId,
          ],
        ],
  );
  return [HEADERS, ...rows]
    .map((row) => row.map((field) => quoted(field, separator)).join(separator))
    .join("\r\n");
}

function quoted(field: string, separator: string): string {
  return field.includes(separator) || /["\r\n]/u.test(field)
    ? `"${field.replaceAll('"', '""')}"`
    : field;
}

export function decimalSignOf(locale: string): string {
  return (
    new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")
      ?.value ?? "."
  );
}

export function sellingCsv(
  rows: readonly StoreSelling[],
  printingsById: Readonly<Record<string, Printing>>,
  decimalSign: string,
): string {
  return toCsv(
    rows.map((row) => ({
      ...row,
      printing: printingsById[row.printingId],
      quantity: row.copyIds.length,
    })),
    decimalSign,
  );
}

export function buyingCsv(
  rows: readonly StoreBuying[],
  printingsById: Readonly<Record<string, Printing>>,
  printingsByCardId: ReadonlyMap<string, Printing[]>,
  decimalSign: string,
): string {
  return toCsv(
    rows.map((row) => ({
      ...row,
      isAnyVersion: row.printingId === null,
      printing:
        row.printingId === null
          ? printingsByCardId.get(row.cardId)?.[0]
          : printingsById[row.printingId],
    })),
    decimalSign,
  );
}

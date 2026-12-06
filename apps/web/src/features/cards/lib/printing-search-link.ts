import type { Printing } from "@openrift/shared/types/catalog";

type LinkedPrinting = Pick<Printing, "shortCode" | "finish" | "language" | "pairedSide">;

/** A token side carries only its set code ("OGN"), so its paired side's code names the printing. */
export function distinctPrintingCode(printing: {
  shortCode: string;
  pairedSide?: { shortCode: string };
}): string {
  return printing.pairedSide && !/\d/u.test(printing.shortCode)
    ? printing.pairedSide.shortCode
    : printing.shortCode;
}

export function printingCollectionSearch(printing: LinkedPrinting) {
  return {
    q: `cn:${distinctPrintingCode(printing)}`,
    view: "printings" as const,
    finishes: [printing.finish],
    languages: [printing.language],
  };
}

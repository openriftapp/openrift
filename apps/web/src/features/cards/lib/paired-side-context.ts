import { sideKey } from "@openrift/shared/printing-side";
import type { Printing } from "@openrift/shared/types/catalog";
import { createContext } from "react";

type PairedSideLookup = (printing: Printing) => Printing | undefined;

/** Null outside a provider: tiles then show the other side without letting it be flipped to. */
export const PairedSideContext = createContext<PairedSideLookup | null>(null);

export function pairedSideLookup(bySideKey: Readonly<Record<string, Printing>>): PairedSideLookup {
  return (printing) =>
    printing.pairedSide
      ? bySideKey[sideKey({ printingId: printing.printingId, side: printing.side === 1 ? 2 : 1 })]
      : undefined;
}

import { sideKey } from "@openrift/shared/printing-side";
import type { Printing, PrintingPairedSide } from "@openrift/shared/types/catalog";
import type { ReactNode } from "react";

import { DoubleSidedFlip } from "@/features/cards/components/double-sided-flip";
import { useCards } from "@/features/cards/hooks/use-cards";
import { pairedSideOf } from "@/features/cards/lib/printing-designs";

import { CardDetailArt } from "./card-detail-art";

export function CardDetailPairedSide({
  printing,
  pairedSide,
  showImages,
  onSelect,
  children,
}: {
  printing: Printing;
  pairedSide: PrintingPairedSide;
  showImages?: boolean;
  onSelect: (printing: Printing) => void;
  children: ReactNode;
}) {
  const { printingsByCardId } = useCards();
  const entry = pairedSideOf(printing, printingsByCardId.get(pairedSide.cardId) ?? []);
  if (!entry) {
    return children;
  }
  return (
    <DoubleSidedFlip
      key={sideKey(printing)}
      pairedSide={pairedSide}
      back={<CardDetailArt printing={entry} showImages={showImages} frame="native" />}
      onFlip={() => onSelect(entry)}
    >
      {children}
    </DoubleSidedFlip>
  );
}

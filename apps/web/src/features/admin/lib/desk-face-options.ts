import type { DeskImage, DeskPrintingRow } from "@openrift/shared/contracts/admin/printing-desk";
import { printingCode } from "@openrift/shared/printing-label";

export interface DeskFaceOption {
  value: DeskImage["face"];
  label: string;
}

/** A double-faced printing names each image slot by the card on that face. */
export function deskFaceOptions(printing: DeskPrintingRow): DeskFaceOption[] {
  const paired = printing.pairedSide;
  if (!paired) {
    return [{ value: "front", label: "Images" }];
  }
  const [first, other] =
    printing.side === 2
      ? [paired.cardName, printing.cardName]
      : [printing.cardName, paired.cardName];
  return [
    { value: "front", label: `${first}'s face` },
    { value: "back", label: `${other}'s face` },
  ];
}

/** Both cards of a double-faced printing, face 1 first. */
export function deskPrintingName(printing: DeskPrintingRow): string {
  const paired = printing.pairedSide;
  if (!paired) {
    return printing.cardName;
  }
  return printing.side === 2
    ? `${paired.cardName} // ${printing.cardName}`
    : `${printing.cardName} // ${paired.cardName}`;
}

export function deskPrintingCodes(printing: DeskPrintingRow): string {
  return printingCode({
    shortCode: printing.shortCode,
    side: printing.side,
    pairedSide: printing.pairedSide ?? undefined,
  });
}

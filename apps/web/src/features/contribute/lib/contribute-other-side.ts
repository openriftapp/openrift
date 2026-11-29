import { shortCodeFromPublicCode } from "@openrift/shared/printing-code";
import type { Card, Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";

export interface OtherSideOption {
  faceId: string;
  cardName: string;
  publicCode: string;
  finish: string;
}

export function otherSideOptions(
  printings: readonly Printing[],
  cardsById: Readonly<Record<string, Card>>,
  scope: {
    setSlug: string | null;
    language: string | null;
    publicCode?: string | null;
    tokensOnly?: boolean;
  },
): OtherSideOption[] {
  if (scope.setSlug === null) {
    return [];
  }
  const language = scope.language ?? "EN";
  const ownCode = (shortCodeFromPublicCode(scope.publicCode?.trim() ?? "") ?? "").toUpperCase();
  const byFace = new Map<string, OtherSideOption>();
  for (const printing of printings) {
    const card = cardsById[printing.cardId];
    if (
      (scope.tokensOnly === true &&
        card?.superTypes.includes(WellKnown.superType.TOKEN) !== true) ||
      printing.setSlug !== scope.setSlug ||
      printing.language !== language ||
      byFace.has(printing.faceId) ||
      (ownCode !== "" && printing.shortCode.toUpperCase() === ownCode)
    ) {
      continue;
    }
    byFace.set(printing.faceId, {
      faceId: printing.faceId,
      cardName: card?.name ?? printing.shortCode,
      publicCode: printing.publicCode,
      finish: printing.finish,
    });
  }
  return [...byFace.values()].toSorted(
    (a, b) =>
      a.publicCode.localeCompare(b.publicCode) ||
      a.cardName.localeCompare(b.cardName) ||
      a.finish.localeCompare(b.finish),
  );
}

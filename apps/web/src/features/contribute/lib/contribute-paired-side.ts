import { normalizePrintedCode, shortCodeFromPublicCode } from "@openrift/shared/printing-code";
import type { Card, Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";

export interface PairableSide {
  faceId: string;
  cardName: string;
  publicCode: string;
  finish: string;
}

export function pairableSides(
  printings: readonly Printing[],
  cardsById: Readonly<Record<string, Card>>,
  scope: {
    setSlug: string | null;
    language: string | null;
    publicCode?: string | null;
    tokensOnly?: boolean;
  },
): PairableSide[] {
  if (scope.setSlug === null) {
    return [];
  }
  const language = scope.language ?? "EN";
  const ownCode = comparableCode(scope.publicCode ?? null);
  const byFace = new Map<string, PairableSide>();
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

/** The server refuses a pair whose sides share a code, so the wizard catches it first. */
export function sharesCode(first: string | null, other: string | null): boolean {
  return comparableCode(first) !== "" && comparableCode(first) === comparableCode(other);
}

/** Side 1 is the face whose code sorts first. */
export function compareSideCodes(first: string | null, other: string | null): number {
  return comparableCode(first).localeCompare(comparableCode(other));
}

function comparableCode(value: string | null): string {
  const printed = normalizePrintedCode(value ?? "");
  return (shortCodeFromPublicCode(printed) ?? printed).toUpperCase();
}

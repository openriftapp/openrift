import { DAY_MS } from "@openrift/shared/format-date";
import type {
  StoreDemandCard,
  StoreDemandOfferersResponse,
} from "@openrift/shared/types/api/store-demand";

import type {
  OfferedCopies,
  WantedEntry,
} from "../../groups/repositories/friend-group-matches-stock.js";

const NEW_FOR_DAYS = 7;

/** One player's wish or offer. */
export interface DemandPiece {
  cardId: string;
  /** Null for any version of the card. */
  printingId: string | null;
  /** Without a printing, but only some versions of the card will do. */
  isLimited: boolean;
  userId: string;
  copies: number;
  /** Null when a list rule added it. */
  addedAt: Date | null;
}

function countsOf(pieces: readonly DemandPiece[]): { players: number; copies: number } {
  return {
    players: new Set(pieces.map((piece) => piece.userId)).size,
    copies: pieces.reduce((sum, piece) => sum + piece.copies, 0),
  };
}

function versionKey({ printingId, isLimited }: DemandPiece): string {
  return printingId ?? (isLimited ? "some" : "any");
}

/** One row for each card, those that most players want or offer first. */
export function countDemand(pieces: readonly DemandPiece[], now: Date): StoreDemandCard[] {
  return [...Map.groupBy(pieces, (piece) => piece.cardId)]
    .map(([cardId, ofCard]) => {
      const added = ofCard.flatMap((piece) => piece.addedAt?.getTime() ?? []);
      const latest = added.length === 0 ? null : Math.max(...added);
      return {
        cardId,
        ...countsOf(ofCard),
        addedAt: latest === null ? null : new Date(latest).toISOString(),
        isNew: latest !== null && now.getTime() - latest < NEW_FOR_DAYS * DAY_MS,
        versions: [...Map.groupBy(ofCard, versionKey).values()]
          .flatMap((ofVersion) =>
            ofVersion.slice(0, 1).map(({ printingId, isLimited }) => ({
              printingId,
              isLimited,
              ...countsOf(ofVersion),
            })),
          )
          .toSorted(
            (a, b) =>
              Number(b.printingId === null) - Number(a.printingId === null) ||
              b.players - a.players ||
              b.copies - a.copies,
          ),
      };
    })
    .toSorted(
      (a, b) => b.players - a.players || b.copies - a.copies || (a.cardId < b.cardId ? -1 : 1),
    );
}

export function wantedPieces(wanted: readonly WantedEntry[]): DemandPiece[] {
  return wanted.map(({ ownerUserId, quantity, ...entry }) => ({
    ...entry,
    userId: ownerUserId,
    copies: quantity,
  }));
}

/** A copy on two lists of one player is still one copy, dated by the list it was put on by hand. */
export function offeredPieces(supply: OfferedCopies["supply"]): DemandPiece[] {
  return [...Map.groupBy(supply, (entry) => entry.copyId).values()].flatMap((entries) => {
    const added = entries.filter((entry) => entry.sellEntryId !== null);
    const latest = added.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return entries.slice(0, 1).map(({ cardId, printingId, ownerUserId }) => ({
      cardId,
      printingId,
      isLimited: false,
      userId: ownerUserId,
      copies: 1,
      addedAt: latest?.createdAt ?? null,
    }));
  });
}

export function offerersOf(
  cardId: string,
  { supply, ownerNames }: OfferedCopies,
): StoreDemandOfferersResponse["items"] {
  const ofCard = supply.filter((entry) => entry.cardId === cardId);
  return [...Map.groupBy(ofCard, (entry) => entry.ownerUserId)]
    .map(([userId, entries]) => ({
      userId,
      name: ownerNames.get(userId) ?? null,
      copies: new Set(entries.map((entry) => entry.copyId)).size,
      lists: [...new Map(entries.map((entry) => [entry.sellListId, entry.sellListName])).values()],
    }))
    .toSorted((a, b) => b.copies - a.copies || (a.name ?? "").localeCompare(b.name ?? ""));
}

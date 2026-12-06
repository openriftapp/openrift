import type {
  DeskImage,
  DeskPrintingRow,
  DeskSharedPrinting,
} from "@openrift/shared/contracts/admin/printing-desk";

export interface PrintingFace {
  position: 1 | 2;
  faceId: string;
  imageFace: DeskImage["face"];
  cardName: string;
  cardSlug: string;
  setName: string;
  shortCode: string;
  publicCode: string;
  rarity: string;
  finish: string;
  language: string;
  artist: string;
  markerSlugs: string[];
  sharedWith: DeskSharedPrinting[];
}

/** The printing's faces in display order, whichever face the row presents. */
export function printingFaces(row: DeskPrintingRow): PrintingFace[] {
  const own = {
    faceId: row.faceId,
    cardName: row.cardName,
    cardSlug: row.cardSlug,
    setName: row.setName,
    shortCode: row.shortCode,
    publicCode: row.publicCode,
    rarity: row.rarity,
    finish: row.finish,
    language: row.language,
    artist: row.artist,
    markerSlugs: row.markerSlugs,
    sharedWith: row.sharedWith,
  };
  const paired = row.pairedSide;
  if (paired === null) {
    return [{ ...own, position: 1, imageFace: "front" }];
  }
  const other = {
    faceId: paired.faceId,
    cardName: paired.cardName,
    cardSlug: paired.cardSlug,
    setName: paired.setName,
    shortCode: paired.shortCode,
    publicCode: paired.publicCode,
    rarity: paired.rarity,
    finish: paired.finish,
    language: paired.language,
    artist: paired.artist,
    markerSlugs: paired.markerSlugs,
    sharedWith: paired.sharedWith,
  };
  const [first, last] = row.side === 2 ? [other, own] : [own, other];
  return [
    { ...first, position: 1, imageFace: "front" },
    { ...last, position: 2, imageFace: "back" },
  ];
}

/**
 * The desk row a face record opens: the printing the user came from when it carries the face,
 * else an editable row on the face.
 */
export function deskRowForFace(
  rows: readonly DeskPrintingRow[],
  faceId: string,
  fromPrintingId?: string,
): DeskPrintingRow | null {
  const from = rows.find((row) => row.printingId === fromPrintingId);
  if (from !== undefined && printingFaces(from).some((face) => face.faceId === faceId)) {
    return from;
  }
  const onFace = rows.filter((row) => row.faceId === faceId);
  return onFace.find((row) => row.canEdit) ?? onFace[0] ?? null;
}

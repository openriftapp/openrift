import type { AdminPrintingResponse } from "@openrift/shared/types/api/admin";

import { adminFaceDesignKey } from "@/features/admin/lib/card-overview";
import type { CreationDraft } from "@/features/catalog-workspace/lib/creation-draft";

export interface GhostSource {
  key: string;
  draft: CreationDraft | null;
  imageUrl: string | null;
  sourceName: string;
}

export interface PrintingGhost {
  key: string;
  printing: AdminPrintingResponse;
  imageUrl: string | null;
  sourceName: string;
}

/** A slot ignores the partner face: an entry matching a pair on the rest marks that pair occupied. */
export function placePrintingGhosts(
  sources: readonly GhostSource[],
  printings: readonly AdminPrintingResponse[],
  cardId: string,
): { ghosts: PrintingGhost[]; occupiedIds: Set<string> } {
  const slots = Map.groupBy(printings, slotKey);
  const ghosts: PrintingGhost[] = [];
  const occupiedIds = new Set<string>();
  for (const source of sources) {
    const printing = ghostPrinting(source, printings, cardId);
    if (printing === null) {
      continue;
    }
    const occupants = slots.get(slotKey(printing));
    if (occupants === undefined) {
      ghosts.push({
        key: source.key,
        printing,
        imageUrl: source.imageUrl,
        sourceName: source.sourceName,
      });
    } else {
      for (const occupant of occupants) {
        occupiedIds.add(occupant.id);
      }
    }
  }
  return { ghosts, occupiedIds };
}

function slotKey(printing: AdminPrintingResponse): string {
  return `${adminFaceDesignKey(printing)}|${printing.size}@${printing.language}`;
}

function ghostPrinting(
  source: GhostSource,
  printings: readonly AdminPrintingResponse[],
  cardId: string,
): AdminPrintingResponse | null {
  const { draft } = source;
  const face = draft?.faces[0];
  if (draft === null || face === undefined || face.fields.language === "") {
    return null;
  }
  const { fields } = face;
  const set = printings.find(
    (printing) =>
      printing.setId === fields.setId ||
      printing.setSlug.toLowerCase() === fields.setSlug.toLowerCase(),
  );
  const setSlug = set?.setSlug ?? fields.setSlug;
  return {
    id: `ghost:${source.key}`,
    side: 1,
    faceId: "",
    pairedFace: null,
    cardId,
    setId: set?.setId ?? `new-set:${setSlug.toLowerCase()}`,
    setName: set?.setName ?? fields.setName,
    setSlug,
    shortCode: fields.shortCode,
    rarity: fields.rarity,
    artVariant: fields.artVariant,
    isSigned: fields.isSigned,
    isOvernumbered: fields.isOvernumbered,
    markerSlugs: fields.markerSlugs,
    distributionChannelSlugs: draft.printing.distributionChannelSlugs,
    finish: fields.finish,
    size: draft.printing.size,
    artist: fields.artist,
    publicCode: fields.publicCode,
    printedRulesText: fields.printedRulesText,
    printedEffectText: fields.printedEffectText,
    flavorText: fields.flavorText,
    printedName: fields.printedName,
    printedYear: fields.printedYear,
    language: fields.language,
    comment: null,
    releasedAt: null,
    releasePrecision: null,
    setReleasedAt: null,
    setReleasePrecision: null,
    announcedAt: null,
    expectedPrintingId: "",
    canonicalRank: Number.MAX_SAFE_INTEGER,
    fallbackArtMode: "auto",
    fallbackImageFileId: null,
  };
}

import type { ImageMatch } from "@openrift/shared/contracts/admin/card-detail-schemas";
import type {
  CandidateCardResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";
import type { Selectable } from "kysely";

import type {
  CandidateCardsTable,
  CandidatePrintingsTable,
} from "../../../db/tables/candidates.js";
import { isoOrNull } from "../../../lib/iso-date.js";
import type { PairedSideColumns } from "../repositories/candidate-cards-detail.js";

/**
 * Pure row → response mappers for the card-submission candidate surface. The
 * response shapes mirror the columns one-for-one apart from the timestamps, so
 * these spread the row and render `checkedAt` as ISO 8601.
 */

export type CandidateCardRow = Pick<
  Selectable<CandidateCardsTable>,
  | "id"
  | "provider"
  | "name"
  | "types"
  | "superTypes"
  | "domains"
  | "might"
  | "energy"
  | "power"
  | "mightBonus"
  | "rulesText"
  | "effectText"
  | "tags"
  | "shortCode"
  | "externalId"
  | "extraData"
  | "checkedAt"
  | "dismissedValues"
  | "submittedByUserId"
  | "submissionNote"
> & { submittedByName: string | null };

export type CandidatePrintingRow = Pick<
  Selectable<CandidatePrintingsTable>,
  | "id"
  | "candidateCardId"
  | "printingId"
  | "shortCode"
  | "setId"
  | "setName"
  | "rarity"
  | "artVariant"
  | "isSigned"
  | "isOvernumbered"
  | "markerSlugs"
  | "distributionChannelSlugs"
  | "finish"
  | "size"
  | "artist"
  | "publicCode"
  | "printedRulesText"
  | "printedEffectText"
  | "imageUrl"
  | "imageFingerprint"
  | "flavorText"
  | "language"
  | "printedName"
  | "printedYear"
  | "releasedAt"
  | "releasePrecision"
  | "announcedAt"
  | "externalId"
  | "extraData"
  | "checkedAt"
  | "dismissedValues"
  | "pairId"
> &
  Partial<PairedSideColumns>;

export function formatCandidateCard(row: CandidateCardRow): CandidateCardResponse {
  return {
    ...row,
    checkedAt: isoOrNull(row.checkedAt),
  };
}

export function formatCandidatePrinting(
  {
    imageFingerprint: _fingerprint,
    pairId: _pairId,
    pairedId,
    pairedFaceId,
    pairedCandidateName,
    pairedCardId,
    pairedCardName,
    pairedCardSlug,
    pairedPublicCode,
    pairedImageUrl,
    pairedRulesText,
    pairedArtist,
    pairedRarity,
    pairedPrintedName,
    pairedEffectText,
    pairedFlavorText,
    pairedArtVariant,
    pairedIsSigned,
    pairedIsOvernumbered,
    pairedMarkerSlugs,
    pairedPrintedYear,
    ...row
  }: CandidatePrintingRow,
  imageMatch: ImageMatch | null,
): CandidatePrintingResponse {
  return {
    ...row,
    imageMatch,
    checkedAt: isoOrNull(row.checkedAt),
    pairedSide:
      pairedId === null || pairedId === undefined
        ? null
        : {
            candidatePrintingId: pairedId,
            faceId: pairedFaceId ?? null,
            cardId: pairedCardId ?? null,
            cardName: pairedCardName ?? pairedCandidateName ?? null,
            cardSlug: pairedCardSlug ?? null,
            publicCode: pairedPublicCode ?? null,
            imageUrl: pairedImageUrl ?? null,
            printedRulesText: pairedRulesText ?? null,
            artist: pairedArtist ?? null,
            rarity: pairedRarity ?? null,
            printedName: pairedPrintedName ?? null,
            printedEffectText: pairedEffectText ?? null,
            flavorText: pairedFlavorText ?? null,
            artVariant: pairedArtVariant ?? null,
            isSigned: pairedIsSigned ?? null,
            isOvernumbered: pairedIsOvernumbered ?? null,
            markerSlugs: pairedMarkerSlugs ?? [],
            printedYear: pairedPrintedYear ?? null,
          },
  };
}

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
  | "otherFaceId"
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
> & {
  otherCardName?: string | null;
  otherCardSlug?: string | null;
  otherPublicCode?: string | null;
};

export function formatCandidateCard(row: CandidateCardRow): CandidateCardResponse {
  return {
    ...row,
    checkedAt: isoOrNull(row.checkedAt),
  };
}

export function formatCandidatePrinting(
  {
    imageFingerprint: _fingerprint,
    otherFaceId,
    otherCardName,
    otherCardSlug,
    otherPublicCode,
    ...row
  }: CandidatePrintingRow,
  imageMatch: ImageMatch | null,
): CandidatePrintingResponse {
  return {
    ...row,
    imageMatch,
    checkedAt: isoOrNull(row.checkedAt),
    otherSide:
      otherFaceId === null
        ? null
        : {
            faceId: otherFaceId,
            cardName: otherCardName ?? null,
            cardSlug: otherCardSlug ?? null,
            publicCode: otherPublicCode ?? null,
          },
  };
}

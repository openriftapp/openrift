import type { AdminCardSubmission } from "@openrift/shared/contracts/admin/card-submissions";
import type {
  CardSubmissionStatusResponse,
  PendingCardSubmissionResponse,
} from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";

import { isoOrNull } from "../../../lib/iso-date.js";
import type { CardSubmissionRow } from "../repositories/card-submissions.js";

/**
 * `proposedDiff`, `candidateCardId` and `acceptedCardId` are deliberately not
 * exposed: they are review-side bookkeeping, and the first would tell a
 * contributor which of their fields the catalog disagreed with before anyone
 * had looked at it.
 */
export function toCardSubmissionStatus(row: CardSubmissionRow): CardSubmissionStatusResponse {
  return {
    id: row.id,
    kind: row.kind,
    cardName: row.cardName,
    cardSlug: row.cardSlug,
    status: row.status,
    note: row.note,
    reason: row.resolutionReason,
    resolutionNote: row.resolutionNote,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: isoOrNull(row.resolvedAt),
  };
}

export function toAdminCardSubmission(row: CardSubmissionRow): AdminCardSubmission {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    cardName: row.cardName,
    note: row.note,
    reason: row.resolutionReason,
    resolutionNote: row.resolutionNote,
    resolvedAt: isoOrNull(row.resolvedAt),
  };
}

export function externalPhotoUrl(imageUrl: string): URL | null {
  const url = URL.parse(imageUrl);
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

function photoKind(imageUrl: string | null): "upload" | "link" | null {
  if (imageUrl === null) {
    return null;
  }
  if (isSubmissionUploadUrl(imageUrl)) {
    return "upload";
  }
  return externalPhotoUrl(imageUrl) ? "link" : null;
}

type Card = PendingCardSubmissionResponse["card"];
type Side = Omit<PendingCardSubmissionResponse["printings"][number], "otherSide" | "photo"> & {
  imageUrl: string | null;
};

interface PendingDetailRow extends Card {
  withdrawable: boolean;
  printings: (Side & { otherSide: (Side & { card: Card }) | null })[];
}

export function presentPendingDetail({
  printings,
  withdrawable,
  ...card
}: PendingDetailRow): PendingCardSubmissionResponse {
  return {
    withdrawable,
    card,
    printings: printings.map(({ otherSide, ...printing }) => ({
      ...withPhotoKind(printing),
      otherSide: otherSide && withPhotoKind(otherSide),
    })),
  };
}

function withPhotoKind<T extends { imageUrl: string | null }>({ imageUrl, ...side }: T) {
  return { ...side, photo: photoKind(imageUrl) };
}

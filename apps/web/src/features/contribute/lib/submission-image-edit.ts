import type { ImageQuad, ImageRotation } from "@openrift/shared/contracts/admin/card-images";
import type {
  CardSubmissionImageUploadResponse,
  CardSubmissionInput,
  SubmissionImageEdit,
} from "@openrift/shared/contracts/card-submissions";

import { orderQuadFromOrigin } from "@/lib/straighten-quad";

export function turnImage(rotation: ImageRotation, direction: "left" | "right"): ImageRotation {
  const step = direction === "right" ? 90 : 270;
  return ((rotation + step) % 360) as ImageRotation;
}

/**
 * Always a quad, even with the corners on the photo's edges: the stored result takes the card's
 * proportions either way. Corners dragged past each other are put back in clockwise order.
 */
export function submissionImageEdit(
  corners: ImageQuad,
  rotation: ImageRotation,
): SubmissionImageEdit {
  return { quad: orderQuadFromOrigin(corners), rotation };
}

/** An image suggestion carries one printing with one side, the one the photo is for. */
export function withImageEdit(
  payload: CardSubmissionInput,
  edit: SubmissionImageEdit | null,
): CardSubmissionInput {
  if (edit === null) {
    return payload;
  }
  return {
    ...payload,
    printings: payload.printings.map((printing) => ({
      ...printing,
      sides: printing.sides.map((side) => ({ ...side, image_edit: edit })),
    })),
  };
}

export interface PhotoDraft {
  upload: CardSubmissionImageUploadResponse | null;
  corners: ImageQuad | null;
  rotation: ImageRotation;
  link: string;
}

export const EMPTY_PHOTO_DRAFT: PhotoDraft = { upload: null, corners: null, rotation: 0, link: "" };

export function photoLinkUsable(draft: PhotoDraft): boolean {
  const link = draft.link.trim();
  return draft.upload !== null || link === "" || link.startsWith("https://");
}

export function photoFromDraft(
  draft: PhotoDraft,
): { url: string; edit: SubmissionImageEdit | null } | null {
  if (draft.upload !== null) {
    return {
      url: draft.upload.url,
      edit: draft.corners === null ? null : submissionImageEdit(draft.corners, draft.rotation),
    };
  }
  const link = draft.link.trim();
  return link === "" ? null : { url: link, edit: null };
}

import type { ImageQuad, ImageRotation } from "@openrift/shared/contracts/admin/card-images";
import type {
  CardSubmissionInput,
  SubmissionImageEdit,
} from "@openrift/shared/contracts/card-submissions";

import { isFullImageQuad, orderQuadFromOrigin } from "@/lib/straighten-quad";

export function turnImage(rotation: ImageRotation, direction: "left" | "right"): ImageRotation {
  const step = direction === "right" ? 90 : 270;
  return ((rotation + step) % 360) as ImageRotation;
}

/**
 * Corners on the photo's edges mean no crop; null when the photo stays as uploaded. Corners
 * dragged past each other are put back in clockwise order, which the server requires.
 */
export function submissionImageEdit(
  photo: { width: number; height: number },
  corners: ImageQuad,
  rotation: ImageRotation,
): SubmissionImageEdit | null {
  const quad = isFullImageQuad(corners, photo.width, photo.height)
    ? null
    : orderQuadFromOrigin(corners);
  if (quad === null && rotation === 0) {
    return null;
  }
  return { quad, rotation };
}

/** An image suggestion carries one printing, the one the photo is for. */
export function withImageEdit(
  payload: CardSubmissionInput,
  edit: SubmissionImageEdit | null,
): CardSubmissionInput {
  if (edit === null) {
    return payload;
  }
  return {
    ...payload,
    printings: payload.printings.map((printing) => ({ ...printing, image_edit: edit })),
  };
}

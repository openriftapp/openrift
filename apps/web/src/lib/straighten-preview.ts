import type { ImageQuad, ImageRotation } from "@openrift/shared/contracts/admin/card-images";
import type { RgbaImage } from "@openrift/shared/scan/types";
import { straightenedSize, unwarpQuad } from "@openrift/shared/scan/unwarp";

import { fullImageQuad, scaleQuad } from "@/lib/straighten-quad";

const SOURCE_MAX_EDGE = 1400;
const PREVIEW_MAX_EDGE = 360;

export interface PreviewSource {
  frame: RgbaImage;
  scale: number;
}

function fitPreview(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= PREVIEW_MAX_EDGE || longest === 0) {
    return { width: Math.max(1, width), height: Math.max(1, height) };
  }
  const factor = PREVIEW_MAX_EDGE / longest;
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

export function previewSize(quad: ImageQuad): { width: number; height: number } {
  const { width, height } = straightenedSize(quad);
  return fitPreview(width, height);
}

export function rotatedSize(
  width: number,
  height: number,
  rotation: ImageRotation,
): { width: number; height: number } {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

export function readPreviewSource(image: HTMLImageElement): PreviewSource | null {
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (longest === 0) {
    return null;
  }
  const scale = Math.min(1, SOURCE_MAX_EDGE / longest);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) {
    return null;
  }
  context.drawImage(image, 0, 0, width, height);
  try {
    const pixels = context.getImageData(0, 0, width, height);
    return { frame: { data: pixels.data, width, height }, scale };
  } catch (error) {
    console.warn("[straighten] the image's pixels could not be read for the preview", error);
    return null;
  }
}

/**
 * Draws the stored result: straightened to the quad (the whole photo when null), then turned
 * clockwise by `rotation`, the order the server applies them in.
 */
export function drawStraightenedPreview(
  canvas: HTMLCanvasElement,
  source: PreviewSource,
  quad: ImageQuad | null,
  rotation: ImageRotation = 0,
): boolean {
  const { frame } = source;
  const { width, height } =
    quad === null ? fitPreview(frame.width, frame.height) : previewSize(quad);
  const sourceQuad =
    quad === null ? fullImageQuad(frame.width, frame.height) : scaleQuad(quad, source.scale);
  const rectified = unwarpQuad(frame, sourceQuad, width, height);
  if (rectified === null) {
    return false;
  }
  const context = canvas.getContext("2d");
  const scratch = rotation === 0 ? canvas : document.createElement("canvas");
  const scratchContext = rotation === 0 ? context : scratch.getContext("2d");
  if (context === null || scratchContext === null) {
    return false;
  }
  scratch.width = width;
  scratch.height = height;
  const pixels = scratchContext.createImageData(width, height);
  pixels.data.set(rectified.data);
  scratchContext.putImageData(pixels, 0, 0);
  if (rotation === 0) {
    return true;
  }

  const turned = rotatedSize(width, height, rotation);
  canvas.width = turned.width;
  canvas.height = turned.height;
  context.translate(turned.width / 2, turned.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(scratch, -width / 2, -height / 2);
  context.setTransform(1, 0, 0, 1, 0, 0);
  return true;
}

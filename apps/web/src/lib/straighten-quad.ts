import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import { clamp } from "@openrift/shared/math";
import { canonicalizeQuad } from "@openrift/shared/scan/geometry";
import type { Point, Quad } from "@openrift/shared/scan/types";

const DEFAULT_INSET = 0.1;

function toImageQuad(quad: Quad): ImageQuad {
  return [
    { x: quad[0].x, y: quad[0].y },
    { x: quad[1].x, y: quad[1].y },
    { x: quad[2].x, y: quad[2].y },
    { x: quad[3].x, y: quad[3].y },
  ];
}

export function defaultQuad(width: number, height: number): ImageQuad {
  const left = width * DEFAULT_INSET;
  const right = width - left;
  const top = height * DEFAULT_INSET;
  const bottom = height - top;
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

/** Corners on the photo's own edges: the whole photo, nothing cropped. */
export function fullImageQuad(width: number, height: number): ImageQuad {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

export function isFullImageQuad(quad: ImageQuad, width: number, height: number): boolean {
  const full = fullImageQuad(width, height);
  return quad.every((point, index) => point.x === full[index]?.x && point.y === full[index]?.y);
}

export function scaleQuad(quad: ImageQuad, factor: number): ImageQuad {
  return [
    { x: quad[0].x * factor, y: quad[0].y * factor },
    { x: quad[1].x * factor, y: quad[1].y * factor },
    { x: quad[2].x * factor, y: quad[2].y * factor },
    { x: quad[3].x * factor, y: quad[3].y * factor },
  ];
}

export function clampQuad(quad: ImageQuad, width: number, height: number): ImageQuad {
  const clampPoint = (point: Point): Point => ({
    x: clamp(point.x, 0, width),
    y: clamp(point.y, 0, height),
  });
  return [clampPoint(quad[0]), clampPoint(quad[1]), clampPoint(quad[2]), clampPoint(quad[3])];
}

export function orderQuadFromOrigin(quad: Quad): ImageQuad {
  const [a, b, c, d] = toImageQuad(canonicalizeQuad(quad));
  const rotations: ImageQuad[] = [
    [a, b, c, d],
    [b, c, d, a],
    [c, d, a, b],
    [d, a, b, c],
  ];
  return rotations.reduce((best, next) =>
    Math.hypot(next[0].x, next[0].y) < Math.hypot(best[0].x, best[0].y) ? next : best,
  );
}

export function imageToDisplayScale(naturalWidth: number, displayedWidth: number): number {
  if (naturalWidth <= 0 || displayedWidth <= 0) {
    return 1;
  }
  return displayedWidth / naturalWidth;
}

/** Reads the quad off an admin image response that may predate the field. */
export function imageQuadOf(image: { quad?: ImageQuad | null }): ImageQuad | null {
  return image.quad ?? null;
}

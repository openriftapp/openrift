import { CARD_ASPECT } from "../card-orientation";
import { clamp } from "../math";
import { applyHomography, computeHomography } from "./geometry";
import type { Matrix3, Point, Quad, RgbaImage } from "./types";

/** Pixels. */
const MAX_STRAIGHTENED_EDGE = 2400;

function edgeLength(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Output size a quad straightens to: the longer of each opposite edge pair, forced to the card aspect and capped. */
export function straightenedSize(quad: Quad): { width: number; height: number } {
  let width = Math.round(Math.max(edgeLength(quad[0], quad[1]), edgeLength(quad[2], quad[3])));
  let height = Math.round(Math.max(edgeLength(quad[1], quad[2]), edgeLength(quad[3], quad[0])));
  if (height >= width) {
    width = Math.round(height * CARD_ASPECT);
  } else {
    height = Math.round(width * CARD_ASPECT);
  }
  const longest = Math.max(width, height);
  if (longest > MAX_STRAIGHTENED_EDGE) {
    const scale = MAX_STRAIGHTENED_EDGE / longest;
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  return { width, height };
}

/** Whether every corner lies inside a `width` x `height` image and the quad straightens to a non-empty image. */
export function quadFitsImage(quad: Quad, width: number, height: number): boolean {
  const inside = quad.every(
    (point) => point.x >= 0 && point.y >= 0 && point.x <= width && point.y <= height,
  );
  if (!inside) {
    return false;
  }
  const size = straightenedSize(quad);
  return size.width >= 1 && size.height >= 1;
}

/** Convex and clockwise on screen (y down), so it straightens without a mirror or a fold. */
export function isClockwiseConvexQuad(quad: Quad): boolean {
  const [a, b, c, d] = quad;
  const turns: readonly (readonly [Point, Point, Point])[] = [
    [a, b, c],
    [b, c, d],
    [c, d, a],
    [d, a, b],
  ];
  return turns.every(([from, via, to]) => {
    const cross = (via.x - from.x) * (to.y - via.y) - (via.y - from.y) * (to.x - via.x);
    return cross > 0;
  });
}

/**
 * Rectify a detected card into an upright canonical image.
 *
 * The quad is expected in the order {@link canonicalizeQuad} produces, so its
 * first edge is a short side and the result always comes out portrait. Whether
 * the card is actually the right way up, or is a landscape battlefield, is left
 * to the matcher, which tests all four rotations at negligible cost.
 */
export function unwarpCard(
  frame: RgbaImage,
  quad: Quad,
  outWidth: number,
  outHeight: number,
  padding = 0,
): RgbaImage | null {
  const padX = outWidth * padding;
  const padY = outHeight * padding;
  const canonical: Quad = [
    { x: -padX, y: -padY },
    { x: outWidth + padX, y: -padY },
    { x: outWidth + padX, y: outHeight + padY },
    { x: -padX, y: outHeight + padY },
  ];
  const h = computeHomography(canonical, quad);
  if (!h) {
    return null;
  }
  return sample(frame, h, outWidth, outHeight);
}

/** Maps the quad in the given corner order onto the full output rectangle, no reordering and no padding. */
export function unwarpQuad(
  frame: RgbaImage,
  quad: Quad,
  outWidth: number,
  outHeight: number,
): RgbaImage | null {
  const canonical: Quad = [
    { x: 0, y: 0 },
    { x: outWidth, y: 0 },
    { x: outWidth, y: outHeight },
    { x: 0, y: outHeight },
  ];
  const h = computeHomography(canonical, quad);
  if (!h) {
    return null;
  }
  return sample(frame, h, outWidth, outHeight);
}

function sample(frame: RgbaImage, h: Matrix3, outWidth: number, outHeight: number): RgbaImage {
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const { data, width: fw, height: fh } = frame;

  for (let y = 0; y < outHeight; y++) {
    for (let x = 0; x < outWidth; x++) {
      // Sample at pixel centres so the mapping stays symmetric.
      const src = applyHomography(h, { x: x + 0.5, y: y + 0.5 });
      const di = (y * outWidth + x) * 4;

      const sx = src.x - 0.5;
      const sy = src.y - 0.5;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;

      const x0c = clamp(x0, 0, fw - 1);
      const x1c = clamp(x0 + 1, 0, fw - 1);
      const y0c = clamp(y0, 0, fh - 1);
      const y1c = clamp(y0 + 1, 0, fh - 1);

      const i00 = (y0c * fw + x0c) * 4;
      const i10 = (y0c * fw + x1c) * 4;
      const i01 = (y1c * fw + x0c) * 4;
      const i11 = (y1c * fw + x1c) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      for (let c = 0; c < 3; c++) {
        out[di + c] =
          (data[i00 + c] ?? 0) * w00 +
          (data[i10 + c] ?? 0) * w10 +
          (data[i01 + c] ?? 0) * w01 +
          (data[i11 + c] ?? 0) * w11;
      }
      out[di + 3] = 255;
    }
  }

  return { data: out, width: outWidth, height: outHeight };
}

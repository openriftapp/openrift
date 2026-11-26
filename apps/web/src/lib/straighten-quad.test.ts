import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import type { Quad } from "@openrift/shared/scan/types";
import { describe, expect, it } from "vitest";

import {
  clampQuad,
  defaultQuad,
  fullImageQuad,
  imageQuadOf,
  imageToDisplayScale,
  isFullImageQuad,
  orderQuadFromOrigin,
  scaleQuad,
} from "./straighten-quad";

const rect: ImageQuad = [
  { x: 10, y: 20 },
  { x: 110, y: 20 },
  { x: 110, y: 220 },
  { x: 10, y: 220 },
];

describe("defaultQuad", () => {
  it("insets the rectangle by a tenth on every side", () => {
    expect(defaultQuad(1000, 2000)).toStrictEqual([
      { x: 100, y: 200 },
      { x: 900, y: 200 },
      { x: 900, y: 1800 },
      { x: 100, y: 1800 },
    ]);
  });
});

describe("scaleQuad", () => {
  it("multiplies every coordinate", () => {
    expect(scaleQuad(rect, 2)).toStrictEqual([
      { x: 20, y: 40 },
      { x: 220, y: 40 },
      { x: 220, y: 440 },
      { x: 20, y: 440 },
    ]);
  });
});

describe("clampQuad", () => {
  it("pulls corners back inside the image", () => {
    const outside: ImageQuad = [
      { x: -5, y: -5 },
      { x: 150, y: 10 },
      { x: 150, y: 400 },
      { x: 10, y: 400 },
    ];
    expect(clampQuad(outside, 100, 200)).toStrictEqual([
      { x: 0, y: 0 },
      { x: 100, y: 10 },
      { x: 100, y: 200 },
      { x: 10, y: 200 },
    ]);
  });

  it("leaves a quad that already fits untouched", () => {
    expect(clampQuad(rect, 500, 500)).toStrictEqual(rect);
  });
});

describe("orderQuadFromOrigin", () => {
  it("starts at the corner nearest the image origin", () => {
    const rotated: Quad = [
      { x: 200, y: 100 },
      { x: 200, y: 300 },
      { x: 100, y: 300 },
      { x: 100, y: 100 },
    ];
    expect(orderQuadFromOrigin(rotated)[0]).toStrictEqual({ x: 100, y: 100 });
  });

  it("keeps the corners going clockwise", () => {
    const scrambled: Quad = [
      { x: 100, y: 100 },
      { x: 100, y: 300 },
      { x: 200, y: 300 },
      { x: 200, y: 100 },
    ];
    expect(orderQuadFromOrigin(scrambled)).toStrictEqual([
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 300 },
      { x: 100, y: 300 },
    ]);
  });
});

describe("imageToDisplayScale", () => {
  it("divides the displayed width by the natural width", () => {
    expect(imageToDisplayScale(1000, 250)).toBe(0.25);
  });

  it("falls back to 1 before the image is measured", () => {
    expect(imageToDisplayScale(1000, 0)).toBe(1);
    expect(imageToDisplayScale(0, 250)).toBe(1);
  });
});

describe("imageQuadOf", () => {
  it("reads a stored quad", () => {
    expect(imageQuadOf({ quad: rect })).toStrictEqual(rect);
  });

  it("returns null when the field is missing or empty", () => {
    expect(imageQuadOf({})).toBeNull();
    expect(imageQuadOf({ quad: null })).toBeNull();
  });
});

describe("isFullImageQuad", () => {
  it("is true for corners on the photo's own edges", () => {
    expect(isFullImageQuad(fullImageQuad(600, 840), 600, 840)).toBe(true);
  });

  it("is false once one corner moved inward", () => {
    const moved = fullImageQuad(600, 840);
    moved[2] = { x: 590, y: 840 };

    expect(isFullImageQuad(moved, 600, 840)).toBe(false);
  });
});

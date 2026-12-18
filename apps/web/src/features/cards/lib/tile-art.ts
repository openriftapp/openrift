import { sideKey } from "@openrift/shared/printing-side";
import type { ArtFallback } from "@openrift/shared/standard";
import { findPrintingArtFallback } from "@openrift/shared/standard";
import type { Printing } from "@openrift/shared/types/catalog";

import { frontImageId } from "@/features/cards/lib/card-meta";

type PrintingsByCardId = ReadonlyMap<string, readonly Printing[]>;

// Keyed by the candidates array, which is stable per catalog fetch.
const fallbackCache = new WeakMap<readonly Printing[], Map<string, ArtFallback | null>>();

export function artFallback(
  printing: Printing,
  printingsByCardId: PrintingsByCardId | undefined,
): ArtFallback | null {
  const candidates = printingsByCardId?.get(printing.cardId);
  if (!candidates) {
    return null;
  }
  let byPrinting = fallbackCache.get(candidates);
  if (!byPrinting) {
    byPrinting = new Map();
    fallbackCache.set(candidates, byPrinting);
  }
  const key = sideKey(printing);
  const cached = byPrinting.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const result = findPrintingArtFallback(printing, candidates);
  byPrinting.set(key, result);
  return result;
}

interface TileArt {
  imageId: string | null;
  fallback: ArtFallback | null;
}

export const NO_TILE_ART: TileArt = { imageId: null, fallback: null };

/** A grid tile shows the printing's own image, else (or when it fails to load) the borrowed art. */
export function tileArt(
  printing: Printing,
  fallbackFor: (printing: Printing) => ArtFallback | null,
): TileArt {
  return { imageId: frontImageId(printing), fallback: fallbackFor(printing) };
}

export function tileImageId(
  printing: Printing,
  printingsByCardId: PrintingsByCardId | undefined,
): string | null {
  const art = tileArt(printing, (shown) => artFallback(shown, printingsByCardId));
  return art.imageId ?? art.fallback?.image.imageId ?? null;
}

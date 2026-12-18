import { compareWithLanguagePreference } from "./printing-select.js";
import type { Printing, PrintingImage } from "./types/catalog.js";
import { LOW_RARITIES, WellKnown } from "./well-known.js";

type StandardCheckFields = Pick<
  Printing,
  | "artVariant"
  | "isSigned"
  | "isOvernumbered"
  | "markers"
  | "finish"
  | "rarity"
  | "size"
  | "hasFoilTwin"
>;

type FallbackCandidateFields = StandardCheckFields &
  Pick<
    Printing,
    | "printingId"
    | "cardId"
    | "language"
    | "canonicalRank"
    | "images"
    | "fallbackArtMode"
    | "fallbackImageId"
  >;

export type FallbackArtTag =
  | { kind: "substitute" }
  | { kind: "language"; language: string }
  | { kind: "marker"; slug: string; label: string }
  | { kind: "artVariant"; slug: string }
  | { kind: "overnumbered" }
  | { kind: "signed" }
  | { kind: "finish"; slug: string };

type FallbackTagFields = Pick<
  Printing,
  "language" | "markers" | "artVariant" | "isOvernumbered" | "isSigned" | "finish"
>;

/**
 * The printing's treatments the shown artwork lacks, plus its language when that differs.
 * A pinned substitute has no printing behind it, so `artPrinting` is null.
 */
export function fallbackArtDifferences(
  printing: FallbackTagFields,
  artPrinting: FallbackTagFields | null,
): FallbackArtTag[] {
  const tags: FallbackArtTag[] = [];
  if (artPrinting === null) {
    tags.push({ kind: "substitute" });
  } else if (printing.language !== artPrinting.language) {
    tags.push({ kind: "language", language: artPrinting.language });
  }
  const artMarkers = new Set(artPrinting?.markers.map((marker) => marker.slug));
  for (const marker of printing.markers) {
    if (!artMarkers.has(marker.slug)) {
      tags.push({ kind: "marker", slug: marker.slug, label: marker.label });
    }
  }
  const artVariant = printing.artVariant || WellKnown.artVariant.NORMAL;
  if (
    artVariant !== WellKnown.artVariant.NORMAL &&
    (artPrinting?.artVariant || WellKnown.artVariant.NORMAL) !== artVariant
  ) {
    tags.push({ kind: "artVariant", slug: artVariant });
  }
  if (printing.isOvernumbered && !artPrinting?.isOvernumbered) {
    tags.push({ kind: "overnumbered" });
  }
  if (printing.isSigned && !artPrinting?.isSigned) {
    tags.push({ kind: "signed" });
  }
  if (
    (printing.finish === WellKnown.finish.METAL ||
      printing.finish === WellKnown.finish.METAL_DELUXE ||
      printing.finish === WellKnown.finish.SHATTER_FOIL) &&
    artPrinting?.finish !== printing.finish
  ) {
    tags.push({ kind: "finish", slug: printing.finish });
  }
  return tags;
}

/**
 * The plain collectible version of a card, excluding every premium,
 * promotional, or collector treatment. Always-foil rarities count foil as
 * standard, but their normal finish only when no foil twin exists.
 */
export function isStandardPrinting(printing: StandardCheckFields): boolean {
  if ((printing.artVariant || WellKnown.artVariant.NORMAL) !== WellKnown.artVariant.NORMAL) {
    return false;
  }
  if (printing.isOvernumbered) {
    return false;
  }
  if (printing.isSigned) {
    return false;
  }
  if (printing.markers.length > 0) {
    return false;
  }
  if (printing.rarity === WellKnown.rarity.SHOWCASE) {
    return false;
  }
  if (printing.size !== WellKnown.cardSize.STANDARD) {
    return false;
  }
  const { finish, rarity } = printing;
  if (
    finish === WellKnown.finish.METAL ||
    finish === WellKnown.finish.METAL_DELUXE ||
    finish === WellKnown.finish.SHATTER_FOIL
  ) {
    return false;
  }
  if (LOW_RARITIES.has(rarity)) {
    return finish === WellKnown.finish.NORMAL;
  }
  if (finish === WellKnown.finish.FOIL) {
    return true;
  }
  return finish === WellKnown.finish.NORMAL && printing.hasFoilTwin !== true;
}

export interface StandardArtFallback<T = Printing> {
  printing: T | null;
  image: PrintingImage;
}

/**
 * `candidates` must already be scoped to one card. A pin whose image belongs
 * to another card resolves to a null printing, not an error.
 */
function resolvePinnedArt<T extends FallbackCandidateFields>(
  imageId: string,
  printing: T,
  candidates: readonly T[],
): StandardArtFallback<T> {
  const source = candidates.find(
    (c) => c.printingId !== printing.printingId && c.images.some((img) => img.imageId === imageId),
  );
  return { printing: source ?? null, image: { imageId } };
}

/**
 * An admin override wins: "none" suppresses the substitute, "pinned" shows the pinned file.
 * A "pinned" printing with no servable image yet falls through to the derived search.
 */
export function findStandardArtFallback<T extends FallbackCandidateFields>(
  printing: T,
  candidates: readonly T[],
): StandardArtFallback<T> | null {
  if (printing.fallbackArtMode === "none") {
    return null;
  }
  if (printing.fallbackArtMode === "pinned" && printing.fallbackImageId !== undefined) {
    return resolvePinnedArt(printing.fallbackImageId, printing, candidates);
  }
  const ranked = candidates
    .filter(
      (c) =>
        c.printingId !== printing.printingId &&
        c.cardId === printing.cardId &&
        isStandardPrinting(c),
    )
    .toSorted((a, b) => a.canonicalRank - b.canonicalRank);
  const languages =
    printing.language === WellKnown.language.EN
      ? [WellKnown.language.EN]
      : [printing.language, WellKnown.language.EN];
  for (const language of languages) {
    for (const candidate of ranked) {
      if (candidate.language !== language) {
        continue;
      }
      const image = candidate.images[0];
      if (image) {
        return { printing: candidate, image };
      }
    }
  }
  return null;
}

type MatchingArtCandidate = FallbackCandidateFields &
  Pick<Printing, "setId" | "shortCode" | "side"> & {
    pairedSide?: { cardId: string };
  };

/**
 * Prefers a printing of the same set with the same treatment (same collector number first),
 * then the standard printing. Admin overrides behave as in {@link findStandardArtFallback}.
 */
export function findPrintingArtFallback<T extends MatchingArtCandidate>(
  printing: T,
  candidates: readonly T[],
): StandardArtFallback<T> | null {
  if (
    printing.fallbackArtMode === "none" ||
    (printing.fallbackArtMode === "pinned" && printing.fallbackImageId !== undefined)
  ) {
    return findStandardArtFallback(printing, candidates);
  }
  const languages = [printing.language, WellKnown.language.EN];
  const markerSlugs = new Set(printing.markers.map((marker) => marker.slug));
  const sameCode = (candidate: T) => (candidate.shortCode === printing.shortCode ? 0 : 1);
  const closest = candidates
    .filter(
      (candidate) =>
        candidate.cardId === printing.cardId &&
        candidate.printingId !== printing.printingId &&
        candidate.setId === printing.setId &&
        candidate.pairedSide?.cardId === printing.pairedSide?.cardId &&
        (printing.pairedSide?.cardId !== printing.cardId || candidate.side === printing.side) &&
        languages.includes(candidate.language) &&
        candidate.artVariant === printing.artVariant &&
        candidate.isOvernumbered === printing.isOvernumbered &&
        candidate.isSigned === printing.isSigned &&
        candidate.finish === printing.finish &&
        candidate.rarity === printing.rarity &&
        candidate.size === printing.size &&
        candidate.markers.length === markerSlugs.size &&
        candidate.markers.every((marker) => markerSlugs.has(marker.slug)),
    )
    .toSorted((a, b) => sameCode(a) - sameCode(b) || compareWithLanguagePreference(a, b, languages))
    .find((candidate) => candidate.images.length > 0);
  const image = closest?.images[0];
  return closest && image
    ? { printing: closest, image }
    : findStandardArtFallback(printing, candidates);
}

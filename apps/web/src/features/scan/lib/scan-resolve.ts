import type { Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";

import type { BoardReadCard } from "@/features/scan/lib/scan-locks";

/**
 * Bank keys are image ids; printings sharing a render share a key, so one key
 * can map to several printings.
 */
export interface ScanPrintingIndex {
  byImageId: Map<string, Printing[]>;
  /** All bank keys belonging to one artwork, for unresolved locks. */
  keysByArtKey: Map<string, string[]>;
  byLanguageAgnosticKey: Map<string, Printing[]>;
}

/** One unresolved lock waiting for the user to name its printing. */
export interface PickerRequest {
  artKey: string;
  candidates: Printing[];
  currentId?: string;
}

/** Build once per catalog/bank pair, not per lock. */
export function buildScanPrintingIndex(
  allPrintings: readonly Printing[],
  bank: { artKeys: ReadonlyMap<string, string> },
): ScanPrintingIndex {
  const byImageId = new Map<string, Printing[]>();
  for (const printing of allPrintings) {
    for (const image of printing.images) {
      const list = byImageId.get(image.imageId);
      if (list) {
        list.push(printing);
      } else {
        byImageId.set(image.imageId, [printing]);
      }
    }
  }
  const keysByArtKey = new Map<string, string[]>();
  for (const [key, artKey] of bank.artKeys) {
    const list = keysByArtKey.get(artKey);
    if (list) {
      list.push(key);
    } else {
      keysByArtKey.set(artKey, [key]);
    }
  }
  const byLanguageAgnosticKey = Map.groupBy(allPrintings, (printing) =>
    languageAgnosticKeyOf(printing),
  );
  return { byImageId, keysByArtKey, byLanguageAgnosticKey };
}

/**
 * Key over everything except finish, language, and markers: the three things
 * the resolver decides on its own.
 */
function baseKeyOf(printing: Printing): string {
  return [
    pairedSideKeyOf(printing.pairedSide),
    printing.shortCode,
    printing.artVariant,
    printing.size,
    printing.isSigned ? "signed" : "",
    printing.isOvernumbered ? "overnumbered" : "",
  ].join("|");
}

function markerSlugsKey(markers: readonly { slug: string }[]): string {
  return markers
    .map((marker) => marker.slug)
    .toSorted()
    .join("+");
}

export function markerKeyOf(printing: Printing): string {
  return markerSlugsKey(printing.markers);
}

/** Faces are per language and finish, so the paired face's id would split one physical card apart. */
function pairedSideKeyOf(pairedSide: Printing["pairedSide"]): string {
  if (pairedSide === undefined) {
    return "";
  }
  return [
    pairedSide.cardId,
    pairedSide.shortCode,
    pairedSide.artVariant ?? "",
    pairedSide.isSigned ? "signed" : "",
    pairedSide.isOvernumbered ? "overnumbered" : "",
    markerSlugsKey(pairedSide.markers ?? []),
  ].join("/");
}

/**
 * Key over everything except finish and language: printings sharing it are
 * the same physical variant printed in several languages.
 */
function languageAgnosticKeyOf(printing: Printing): string {
  return [baseKeyOf(printing), markerKeyOf(printing)].join("|");
}

/** Printings sharing a variant key differ only in finish, which no scan can tell apart. */
function variantKeyOf(printing: Printing): string {
  return [printing.language, languageAgnosticKeyOf(printing)].join("|");
}

/** Normal, when the group has one; otherwise the group's canonical printing. */
function defaultOfFinishGroup(group: readonly Printing[]): Printing {
  const normal = group.find((printing) => printing.finish === "normal");
  if (normal) {
    return normal;
  }
  const [canonical] = group.toSorted((a, b) => a.canonicalRank - b.canonicalRank);
  if (canonical === undefined) {
    throw new Error("scan-resolve: finish group is empty");
  }
  return canonical;
}

/** The disambiguation stage reports a marker when it sees one, so an unread marker means plain. */
function withoutMarkedVariants(candidates: readonly Printing[]): readonly Printing[] {
  const plain = candidates.filter((printing) => printing.markers.length === 0);
  return plain.length > 0 ? plain : candidates;
}

/** No scan can tell card size. */
function withoutOversizedVariants(candidates: readonly Printing[]): readonly Printing[] {
  const standard = candidates.filter((printing) => printing.size !== WellKnown.cardSize.OVERSIZED);
  return standard.length > 0 ? standard : candidates;
}

function languageSiblings(
  candidates: readonly Printing[],
  index: ScanPrintingIndex,
  language?: string,
): Printing[] {
  const variants = new Set(candidates.map((printing) => languageAgnosticKeyOf(printing)));
  return [...variants]
    .flatMap((variant) => index.byLanguageAgnosticKey.get(variant) ?? [])
    .filter((printing) => language === undefined || printing.language === language);
}

/**
 * Swaps within the same {@link languageAgnosticKeyOf} only; a card that does
 * not exist in the preferred language keeps the engine's answer.
 */
function inPreferredLanguage(
  picked: readonly Printing[],
  index: ScanPrintingIndex,
  preferredLanguage: string,
): Printing[] {
  if (picked.some((printing) => printing.language === preferredLanguage)) {
    return [...picked];
  }
  const swapped = languageSiblings(
    withoutMarkedVariants(withoutOversizedVariants(picked)),
    index,
    preferredLanguage,
  );
  return swapped.length > 0 ? swapped : [...picked];
}

function withLanguageSiblings(
  candidates: readonly Printing[],
  index: ScanPrintingIndex,
  language?: string,
): Printing[] {
  const ids = new Set(candidates.map((printing) => printing.printingId));
  const added = languageSiblings(candidates, index, language).filter(
    (printing) => !ids.has(printing.printingId),
  );
  return [...candidates, ...added];
}

/** How the page should handle one lock. */
export type LockResolution =
  | {
      /** Add `printing` right away; `finishSiblings` feed the tray's finish switch. */
      kind: "auto";
      printing: Printing;
      finishSiblings: Printing[];
    }
  | {
      /** Neither the engine nor the catalog settled on one variant; the user picks. */
      kind: "picker";
      candidates: Printing[];
    }
  | {
      /** The bank knows a render the catalog does not; nothing to add. */
      kind: "unknown";
    };

/**
 * A stated card language overrides the engine's pick on a resolved lock and
 * breaks ties on an unresolved one; no preference keeps the engine's read.
 */
export function resolveLock(
  lock: { key: string; artKey: string; resolved: boolean },
  index: ScanPrintingIndex,
  preferredLanguage?: string,
): LockResolution {
  const artKeys = index.keysByArtKey.get(lock.artKey) ?? [lock.key];
  const printingsFor = (keys: readonly string[]) => [
    ...new Map(
      keys
        .flatMap((key) => index.byImageId.get(key) ?? [])
        .map((printing) => [printing.printingId, printing] as const),
    ).values(),
  ];
  let candidates = printingsFor(lock.resolved ? [lock.key] : artKeys);
  if (candidates.length === 0) {
    return { kind: "unknown" };
  }
  if (preferredLanguage !== undefined) {
    candidates = lock.resolved
      ? inPreferredLanguage(candidates, index, preferredLanguage)
      : withLanguageSiblings(candidates, index, preferredLanguage);
  }
  // Markers must narrow before language, or a card plain and stamped in
  // several languages would not settle both at once.
  let narrowed: readonly Printing[] = candidates;
  if (Map.groupBy(narrowed, variantKeyOf).size > 1) {
    narrowed = withoutMarkedVariants(withoutOversizedVariants(narrowed));
  }
  if (preferredLanguage !== undefined && Map.groupBy(narrowed, variantKeyOf).size > 1) {
    const agnosticGroups = Map.groupBy(narrowed, languageAgnosticKeyOf);
    const preferred = narrowed.filter((printing) => printing.language === preferredLanguage);
    if (agnosticGroups.size === 1 && preferred.length > 0) {
      narrowed = preferred;
    }
  }
  const groups = Map.groupBy(narrowed, variantKeyOf);
  const [group] = [...groups.values()];
  if (groups.size > 1 || group === undefined) {
    return { kind: "picker", candidates: sortForPicker(withLanguageSiblings(candidates, index)) };
  }
  const printing = defaultOfFinishGroup(group);
  return {
    kind: "auto",
    printing,
    finishSiblings: group.filter((sibling) => sibling.printingId !== printing.printingId),
  };
}

/** Every printing of each card, for labels that must name what sets a printing apart. */
export function printingsByCardId(
  allPrintings: readonly Printing[],
): ReadonlyMap<string, Printing[]> {
  return Map.groupBy(allPrintings, (printing) => printing.cardId);
}

/** Stable picker order: language, then set code, then finish (normal first via canonical rank). */
export function sortForPicker(candidates: readonly Printing[]): Printing[] {
  const unique = [
    ...new Map(candidates.map((printing) => [printing.printingId, printing])).values(),
  ];
  return unique.toSorted(
    (a, b) =>
      a.language.localeCompare(b.language) ||
      a.shortCode.localeCompare(b.shortCode) ||
      a.canonicalRank - b.canonicalRank,
  );
}

export interface BoardResolution {
  added: Printing[];
  pickers: PickerRequest[];
  unknownKeys: string[];
}

export function resolveBoardRead(
  cards: readonly BoardReadCard[],
  index: ScanPrintingIndex,
  artKeyOf: (key: string) => string,
  preferredLanguage?: string,
): BoardResolution {
  const result: BoardResolution = { added: [], pickers: [], unknownKeys: [] };
  for (const card of cards) {
    if (card.alternatives.length > 0) {
      const keys = [card.key, ...card.alternatives];
      const candidates = keys.flatMap((key) => {
        const resolution = resolveLock(
          { key, artKey: artKeyOf(key), resolved: false },
          index,
          preferredLanguage,
        );
        if (resolution.kind === "auto") {
          return [resolution.printing, ...resolution.finishSiblings];
        }
        return resolution.kind === "picker" ? resolution.candidates : [];
      });
      if (candidates.length === 0) {
        result.unknownKeys.push(card.key);
        continue;
      }
      result.pickers.push({
        artKey: card.artKey,
        candidates: sortForPicker(withLanguageSiblings(candidates, index)),
      });
      continue;
    }
    const resolution = resolveLock(card, index, preferredLanguage);
    if (resolution.kind === "unknown") {
      result.unknownKeys.push(card.key);
    } else if (resolution.kind === "picker") {
      result.pickers.push({ artKey: card.artKey, candidates: resolution.candidates });
    } else {
      result.added.push(resolution.printing);
    }
  }
  return result;
}

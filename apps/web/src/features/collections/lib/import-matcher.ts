import { legendDisplayName, normalizeNameForIdentity } from "@openrift/shared/card-name";
import type { CardResolution, CardSearchIndex, CodeIndex } from "@openrift/shared/card-search";
import { buildCodeIndex, lookupCode, resolveCard } from "@openrift/shared/card-search";
import { squashForSearch } from "@openrift/shared/search-fold";
import type { Printing } from "@openrift/shared/types/catalog";

import type { CardSearchRow } from "@/features/cards/lib/card-lookup-rows";
import { cardLookupIndex } from "@/features/cards/lib/card-lookup-rows";
import type { ImportEntry } from "@/features/collections/lib/import-parsers";

function onlyOne<Item>(items: readonly Item[]): Item | undefined {
  return items.length === 1 ? items[0] : undefined;
}

export type MatchStatus = "exact" | "needs-review" | "unresolved";

export interface MatchedEntry {
  entry: ImportEntry;
  status: MatchStatus;
  resolvedPrinting: Printing | null;
  candidates: Printing[];
  suggestedName?: string;
}

function buildPrintingIndex(allPrintings: Printing[]): PrintingIndex {
  return new PrintingIndex(allPrintings);
}

class PrintingIndex {
  private readonly byShortCode = new Map<string, Printing[]>();
  private readonly bySquashedCode: CodeIndex<null, Printing>;
  private readonly ambiguousSquashedCodes = new Set<string>();
  private readonly nameIndex: CardSearchIndex<CardSearchRow>;
  private readonly byCardId = new Map<string, CardSearchRow>();

  constructor(allPrintings: Printing[]) {
    for (const printing of allPrintings) {
      const key = printing.shortCode.toLowerCase();
      let group = this.byShortCode.get(key);
      if (!group) {
        group = [];
        this.byShortCode.set(key, group);
      }
      group.push(printing);
    }

    this.bySquashedCode = buildCodeIndex(
      allPrintings.map((printing) => ({ card: null, printing })),
    );
    const shortCodeBySquashed = new Map<string, string>();
    for (const printing of allPrintings) {
      for (const code of [printing.shortCode, printing.publicCode]) {
        const key = squashForSearch(code);
        const seen = shortCodeBySquashed.get(key);
        if (seen === undefined) {
          shortCodeBySquashed.set(key, printing.shortCode);
        } else if (seen !== printing.shortCode) {
          this.ambiguousSquashedCodes.add(key);
        }
      }
    }

    this.nameIndex = cardLookupIndex(allPrintings);
    for (const { card } of this.nameIndex.entries) {
      this.byCardId.set(card.id, card);
    }
  }

  resolveName(cardName: string): CardResolution<CardSearchRow> {
    return resolveCard(this.nameIndex, cardName);
  }

  lookupByCode(sourceCode: string): Printing[] {
    const direct = this.byShortCode.get(sourceCode.toLowerCase());
    if (direct && direct.length > 0) {
      return direct;
    }

    // Punctuation and spacing drift, e.g. "ogn 001" or a public code. Squashing folds a
    // trailing "*" away, so it runs after the exact key and skips keys two codes share.
    const squashed = this.ambiguousSquashedCodes.has(squashForSearch(sourceCode))
      ? undefined
      : lookupCode(this.bySquashedCode, sourceCode);
    if (squashed) {
      return this.byShortCode.get(squashed.printing.shortCode.toLowerCase()) ?? [];
    }

    // e.g. "OGN-001a" → "OGN-001"
    const baseMatch = /^(?<base>[A-Z][A-Z0-9]{2}-[A-Z0-9]{3})[a-z*]$/iu.exec(sourceCode);
    const basePrefix = baseMatch?.[1];
    if (basePrefix !== undefined) {
      const base = this.byShortCode.get(basePrefix.toLowerCase());
      if (base && base.length > 0) {
        return base;
      }
    }

    return [];
  }

  /** e.g. "OGN-249-Release" → "OGN-249", returning all printings of that card. */
  lookupByBaseCode(sourceCode: string): Printing[] {
    const parts = sourceCode.split("-");
    for (let length = parts.length - 1; length >= 2; length--) {
      const candidate = parts.slice(0, length).join("-").toLowerCase();
      const found = this.byShortCode.get(candidate);
      const firstFound = found?.[0];
      if (found && firstFound) {
        // By card id, not name: two cards can share a name, but the code already picked this one.
        return this.byCardId.get(firstFound.cardId)?.printings ?? found;
      }
    }
    return [];
  }
}

export function matchEntries(
  entries: ImportEntry[],
  allPrintings: Printing[],
  fallbackLanguage?: string,
): MatchedEntry[] {
  const index = buildPrintingIndex(allPrintings);
  const named = new Map(
    entries.some((entry) => entry.printingId !== undefined)
      ? allPrintings.toReversed().map((printing) => [printing.printingId, printing])
      : [],
  );
  return entries.map((entry) => {
    const printing = entry.printingId === undefined ? undefined : named.get(entry.printingId);
    return printing !== undefined && fitsNamedPrinting(entry, printing)
      ? { entry, status: "exact", resolvedPrinting: printing, candidates: [printing] }
      : matchSingleEntry(entry, index, fallbackLanguage);
  });
}

/** A line copied and changed by hand may still carry the id of the printing it came from. */
function fitsNamedPrinting(entry: ImportEntry, printing: Printing): boolean {
  const markers = new Set(printing.markers.map((marker) => marker.slug));
  const promo = new Set(entry.promoSlug?.split("+"));
  return (
    printing.shortCode.toLowerCase() === entry.sourceCode.toLowerCase() &&
    printing.finish === entry.finish &&
    printing.artVariant === entry.artVariant &&
    markers.size === promo.size &&
    [...promo].every((slug) => markers.has(slug)) &&
    (entry.isOvernumbered === undefined || entry.isOvernumbered === printing.isOvernumbered) &&
    (entry.language === undefined || entry.language === printing.language)
  );
}

function sameName(written: string, name: string): boolean {
  return squashForSearch(written) === squashForSearch(name);
}

function narrowToPair(candidates: Printing[], entry: ImportEntry): Printing[] {
  const paired = entry.pairedCardName;
  if (paired === undefined) {
    return candidates;
  }
  const pairs = candidates.filter(
    (printing) =>
      printing.pairedSide !== undefined &&
      sameName(entry.cardName, legendDisplayName(printing.card)) &&
      sameName(paired, printing.pairedSide.cardName),
  );
  return pairs.length > 0 ? pairs : candidates;
}

function narrowByLanguage(candidates: Printing[], language?: string): Printing[] {
  if (!language || candidates.length === 0) {
    return candidates;
  }
  const filtered = candidates.filter((printing) => printing.language === language);
  return filtered.length > 0 ? filtered : candidates;
}

function matchSingleEntry(
  entry: ImportEntry,
  index: PrintingIndex,
  fallbackLanguage?: string,
): MatchedEntry {
  const language = entry.language ?? fallbackLanguage;

  const codeMatches = narrowToPair(index.lookupByCode(entry.sourceCode), entry);

  if (codeMatches.length > 0) {
    const langMatches = narrowByLanguage(codeMatches, language);
    const finishMatches = langMatches.filter((printing) => printing.finish === entry.finish);

    // Finish in the CSV may not reflect the promo printing's actual finish, so promo
    // slug is matched separately. Multiple markers are joined with "+"; all must match.
    if (entry.promoSlug) {
      const promoSlugs = entry.promoSlug.split("+");
      if (entry.exactPrinting) {
        const exactMatch = onlyOne(
          finishMatches.filter(
            (printing) =>
              printing.markers.length === promoSlugs.length &&
              promoSlugs.every((slug) => printing.markers.some((m) => m.slug === slug)),
          ),
        );
        if (exactMatch) {
          return {
            entry,
            status: "exact",
            resolvedPrinting: exactMatch,
            candidates: langMatches,
          };
        }
      }
      const promoMatches = langMatches.filter((printing) =>
        promoSlugs.every((slug) => printing.markers.some((m) => m.slug === slug)),
      );
      const onlyPromoMatch = onlyOne(promoMatches);
      if (onlyPromoMatch) {
        return {
          entry,
          status: "exact",
          resolvedPrinting: onlyPromoMatch,
          candidates: langMatches,
        };
      }
      if (promoMatches.length > 1) {
        return {
          entry,
          status: "needs-review",
          resolvedPrinting: null,
          candidates: langMatches,
        };
      }
      // No matching promo printing (possibly renamed): don't auto-resolve to the non-promo base.
      return {
        entry,
        status: "needs-review",
        resolvedPrinting: null,
        candidates: langMatches,
      };
    }

    // Known promo without a specific slug (e.g. RiftMana's -p suffix): don't auto-resolve to the base.
    if (entry.isPromo) {
      const promoMatches = langMatches.filter((printing) => printing.markers.length > 0);
      const onlyPromoMatch = onlyOne(promoMatches);
      if (onlyPromoMatch) {
        return {
          entry,
          status: "exact",
          resolvedPrinting: onlyPromoMatch,
          candidates: langMatches,
        };
      }
      return {
        entry,
        status: "needs-review",
        resolvedPrinting: null,
        candidates: promoMatches.length > 0 ? promoMatches : langMatches,
      };
    }

    const onlyFinishMatch = onlyOne(finishMatches);
    if (onlyFinishMatch) {
      return {
        entry,
        status: "exact",
        resolvedPrinting: onlyFinishMatch,
        candidates: langMatches,
      };
    }

    if (finishMatches.length > 1) {
      // CSV doesn't distinguish signed/promo variants, so prefer the plain base printing.
      const base = finishMatches.filter(
        (printing) => printing.markers.length === 0 && !printing.isSigned,
      );
      const onlyBase = onlyOne(base);
      if (onlyBase) {
        return {
          entry,
          status: "exact",
          resolvedPrinting: onlyBase,
          candidates: langMatches,
        };
      }

      return {
        entry,
        status: "needs-review",
        resolvedPrinting: null,
        candidates: finishMatches,
      };
    }

    return {
      entry,
      status: "needs-review",
      resolvedPrinting: null,
      candidates: langMatches,
    };
  }

  const resolution = index.resolveName(entry.cardName);
  if (resolution.status !== "unmatched") {
    const groups = resolution.status === "matched" ? [resolution.card] : resolution.candidates;
    const langMatches = narrowByLanguage(
      narrowToPair(
        groups.flatMap((group) => group.printings),
        entry,
      ),
      language,
    );

    const finishMatches = langMatches.filter(
      (printing) =>
        printing.finish === entry.finish &&
        printing.artVariant === entry.artVariant &&
        (entry.isOvernumbered === undefined || printing.isOvernumbered === entry.isOvernumbered),
    );

    const onlyFinishMatch = onlyOne(finishMatches);
    if (onlyFinishMatch) {
      return {
        entry,
        status: "needs-review",
        resolvedPrinting: onlyFinishMatch,
        candidates: langMatches,
        suggestedName: groups[0]?.displayName,
      };
    }

    return {
      entry,
      status: "needs-review",
      resolvedPrinting: null,
      candidates: langMatches,
      suggestedName: groups[0]?.displayName,
    };
  }

  const baseCodeMatches = index.lookupByBaseCode(entry.sourceCode);
  if (baseCodeMatches.length > 0) {
    const langMatches = narrowByLanguage(baseCodeMatches, language);
    return {
      entry,
      status: "needs-review",
      resolvedPrinting: null,
      candidates: langMatches,
    };
  }

  return {
    entry,
    status: "unresolved",
    resolvedPrinting: null,
    candidates: [],
  };
}

/** The suggestion is the name the row already gives, so only the printing is undecided. */
export function suggestionRepeatsName(matched: MatchedEntry): boolean {
  return (
    matched.suggestedName !== undefined &&
    normalizeNameForIdentity(matched.suggestedName) ===
      normalizeNameForIdentity(matched.entry.cardName)
  );
}

export function promoteToExact(matched: MatchedEntry): MatchedEntry {
  if (matched.status === "exact" || matched.candidates.length === 0) {
    return matched;
  }
  const cardIds = new Set(matched.candidates.map((printing) => printing.cardId));
  if (cardIds.size !== 1) {
    return matched;
  }
  return {
    ...matched,
    status: "exact",
    resolvedPrinting: matched.resolvedPrinting ?? matched.candidates[0] ?? null,
  };
}

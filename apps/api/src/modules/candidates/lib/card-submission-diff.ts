/**
 * What a user submission actually proposed to change, expressed as field paths.
 * Not compared: `setId` (slug vs uuid) and rules/effect text (not `cards` columns). Printings match by linked printing
 * id, else by `buildSizedPrintingLinkKey` (never hand-roll it); paths always use the
 * matched live side's unsized key.
 */
import { hasFieldValue, sameFieldValue } from "@openrift/shared/catalog-field-compare";
import { resolveFinish } from "@openrift/shared/printing-accept";

import { buildPrintingLinkKey, buildSizedPrintingLinkKey } from "../../../lib/printing-link-key.js";
import type { ProposedCard, ProposedPrinting } from "../repositories/candidate-cards-review.js";
import type { LivePrintingSnapshot, LiveSnapshot } from "../repositories/card-submissions.js";

/**
 * Case- and whitespace-insensitive: a contributor typing "riot games" for
 * "Riot Games" is not proposing a change, and treating it as one would credit
 * them for a correction the admin never made.
 */
function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

function sameSlugs(a: string[], b: string[]): boolean {
  return a.toSorted().join(",") === b.toSorted().join(",");
}

function sameTags(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const left = a.map((t) => t.toLowerCase()).toSorted();
  const right = b.map((t) => t.toLowerCase()).toSorted();
  return left.every((tag, index) => tag === right[index]);
}

/** A two-sided printing has one row per side; the short code says which one was proposed. */
function linkedSide(
  printing: ProposedPrinting,
  live: LiveSnapshot,
): LivePrintingSnapshot | undefined {
  const sides = printing.printingId ? live.printingsById.get(printing.printingId) : undefined;
  if (!sides) {
    return undefined;
  }
  const shortCode = printing.shortCode.toUpperCase();
  return sides.find((side) => side.shortCode.toUpperCase() === shortCode) ?? sides[0];
}

interface LinkedSideIdentity {
  shortCode: string;
  finish: string;
  markerSlugs: string[];
  language: string | null;
}

/** The key `computeProposedDiff` files a printing's paths under; `linkedSides` in catalog position order. */
export function proposedPrintingKey(
  printing: Pick<ProposedPrinting, "shortCode" | "finish" | "rarity" | "markerSlugs" | "language">,
  linkedSides: LinkedSideIdentity[],
): string | null {
  const shortCode = printing.shortCode.toUpperCase();
  const linked =
    linkedSides.find((side) => side.shortCode.toUpperCase() === shortCode) ?? linkedSides.at(0);
  if (linked) {
    return buildPrintingLinkKey(linked);
  }
  const finish = resolveFinish(printing.finish, printing.rarity);
  if (!finish) {
    return null;
  }
  return buildPrintingLinkKey({
    shortCode: printing.shortCode,
    finish,
    markerSlugs: printing.markerSlugs ?? [],
    language: printing.language ?? null,
  });
}

/**
 * Compare one submission against the live catalog, returning the field paths
 * that differ (e.g. `card.energy`, `printing.OGN-042.artist`).
 *
 * Called twice in a submission's life with the same inputs but a moving live
 * side: once at submit time to record `proposed_diff`, and again at review time
 * to see how much of it the catalog has since adopted.
 */
export function computeProposedDiff(
  proposed: { card: ProposedCard; printings: ProposedPrinting[] },
  live: LiveSnapshot,
): string[] {
  const diff: string[] = [];

  if (live.card === null) {
    diff.push("card.new");
  } else {
    const liveCard = live.card;
    if (!sameText(proposed.card.name, liveCard.name)) {
      diff.push("card.name");
    }
    const proposedType = proposed.card.types?.[0] ?? null;
    if (hasFieldValue(proposedType) && !sameText(proposedType, liveCard.type)) {
      diff.push("card.type");
    }
    const numbers = [
      ["might", proposed.card.might, liveCard.might],
      ["energy", proposed.card.energy, liveCard.energy],
      ["power", proposed.card.power, liveCard.power],
      ["mightBonus", proposed.card.mightBonus, liveCard.mightBonus],
    ] as const;
    for (const [field, proposedValue, liveValue] of numbers) {
      if (hasFieldValue(proposedValue) && proposedValue !== liveValue) {
        diff.push(`card.${field}`);
      }
    }
    const proposedTags = proposed.card.tags ?? [];
    if (proposedTags.length > 0 && !sameTags(proposedTags, liveCard.tags)) {
      diff.push("card.tags");
    }
    const slugLists = [
      ["superTypes", proposed.card.superTypes ?? [], liveCard.superTypes],
      ["domains", proposed.card.domains ?? [], liveCard.domains],
    ] as const;
    for (const [field, proposedSlugs, liveSlugs] of slugLists) {
      if (proposedSlugs.length > 0 && !sameFieldValue(proposedSlugs, liveSlugs, field)) {
        diff.push(`card.${field}`);
      }
    }
  }

  for (const printing of proposed.printings) {
    const linked = linkedSide(printing, live);
    let livePrinting: LivePrintingSnapshot | undefined;
    let key: string;
    if (linked) {
      livePrinting = linked;
      key = linked.key;
      if (printing.shortCode.toUpperCase() !== linked.shortCode.toUpperCase()) {
        diff.push(`printing.${key}.shortCode`);
      }
      if (hasFieldValue(printing.finish) && printing.finish !== linked.finish) {
        diff.push(`printing.${key}.finish`);
      }
      if (hasFieldValue(printing.language) && !sameText(printing.language, linked.language)) {
        diff.push(`printing.${key}.language`);
      }
      if (printing.markerSlugs && !sameSlugs(printing.markerSlugs, linked.markerSlugs)) {
        diff.push(`printing.${key}.markerSlugs`);
      }
    } else {
      const finish = resolveFinish(printing.finish, printing.rarity);
      if (!finish) {
        continue;
      }
      const identity = {
        shortCode: printing.shortCode,
        finish,
        markerSlugs: printing.markerSlugs ?? [],
        language: printing.language ?? null,
      };
      key = buildPrintingLinkKey(identity);
      livePrinting = printing.paired
        ? undefined
        : live.printings.get(
            buildSizedPrintingLinkKey({ ...identity, size: printing.size ?? null }),
          );
    }
    if (!livePrinting) {
      // An unmatched printing is entirely new, whether or not the card exists.
      diff.push(`printing.${key}.new`);
      continue;
    }
    const texts = [
      ["rarity", printing.rarity, livePrinting.rarity],
      ["artist", printing.artist, livePrinting.artist],
      ["artVariant", printing.artVariant, livePrinting.artVariant],
      ["size", printing.size, livePrinting.size],
      ["flavorText", printing.flavorText, livePrinting.flavorText],
      ["printedRulesText", printing.printedRulesText, livePrinting.printedRulesText],
      ["printedEffectText", printing.printedEffectText, livePrinting.printedEffectText],
      ["printedName", printing.printedName, livePrinting.printedName],
    ] as const;
    for (const [field, proposedValue, liveValue] of texts) {
      if (hasFieldValue(proposedValue) && !sameText(proposedValue, liveValue)) {
        diff.push(`printing.${key}.${field}`);
      }
    }
    if (hasFieldValue(printing.isSigned) && printing.isSigned !== livePrinting.isSigned) {
      diff.push(`printing.${key}.isSigned`);
    }
    if (
      hasFieldValue(printing.isOvernumbered) &&
      printing.isOvernumbered !== livePrinting.isOvernumbered
    ) {
      diff.push(`printing.${key}.isOvernumbered`);
    }
    if (hasFieldValue(printing.imageUrl) && !livePrinting.hasImage) {
      diff.push(`printing.${key}.image`);
    }
  }

  return diff;
}

export function adoptedFields(proposedDiff: string[], currentDiff: string[]): string[] {
  const stillDiffering = new Set(currentDiff);
  return proposedDiff.filter((field) => !stillDiffering.has(field));
}

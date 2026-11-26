import { deckCardKey } from "@openrift/shared/deck-cards";
import type { VariantLabelEnumLabels } from "@openrift/shared/printing-label";
import { formatPrintingVariantLabelParts, printingCode } from "@openrift/shared/printing-label";
import type { Printing } from "@openrift/shared/types/catalog";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";

export function printingRowLabel(
  printing: Printing,
  siblings: readonly Printing[],
  labels: VariantLabelEnumLabels,
): string {
  const { language, rest } = formatPrintingVariantLabelParts(printing, siblings, labels);
  return [printingCode(printing), ...(language ? [language] : []), ...rest].join(" · ");
}

export function entryPrintingLabels(
  entries: readonly DeckBuilderCard[],
  resolvePrinting: (cardId: string, preferredPrintingId: string | null) => Printing | undefined,
  labels: VariantLabelEnumLabels,
  standardLabel: string,
  defaultLabel: string,
): Map<string, string> {
  const result = new Map<string, string>();
  const groups = Map.groupBy(entries, (entry) => `${entry.cardId}|${entry.zone}`);
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue;
    }
    const resolved = group.map((entry) => ({
      entry,
      printing: resolvePrinting(entry.cardId, entry.preferredPrintingId),
    }));
    const siblings = resolved.flatMap(({ printing }) => (printing ? [printing] : []));
    const codesDiffer = new Set(siblings.map((printing) => printingCode(printing))).size > 1;
    for (const { entry, printing } of resolved) {
      if (entry.preferredPrintingId === null) {
        result.set(deckCardKey(entry), defaultLabel);
        continue;
      }
      if (!printing) {
        continue;
      }
      const { language, rest } = formatPrintingVariantLabelParts(printing, siblings, labels);
      const parts = [
        ...(codesDiffer ? [printingCode(printing)] : []),
        ...(language ? [language] : []),
        ...rest,
      ];
      result.set(deckCardKey(entry), parts.length > 0 ? parts.join(" · ") : standardLabel);
    }
  }
  return result;
}

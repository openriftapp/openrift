import type { SearchCopy } from "@openrift/shared/search-query/evaluate";
import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";

type CopyEntry = Extract<ListEntryDetailResponse, { kind: "copy" }>;

export function narrowCopyEntries(
  entries: readonly ListEntryDetailResponse[],
  copyById: ReadonlyMap<string, SearchCopy>,
  sidesOf: (entry: CopyEntry) => readonly Printing[],
  matches: (side: Printing, copy: SearchCopy) => boolean,
): { entries: ListEntryDetailResponse[]; copiesByPrinting: Map<string, SearchCopy[]> } {
  const kept: ListEntryDetailResponse[] = [];
  const copiesByPrinting = new Map<string, SearchCopy[]>();
  for (const entry of entries) {
    if (entry.kind !== "copy") {
      continue;
    }
    const copy = copyById.get(entry.copyId);
    if (!copy || !sidesOf(entry).some((side) => matches(side, copy))) {
      continue;
    }
    kept.push(entry);
    const existing = copiesByPrinting.get(entry.printingId);
    if (existing) {
      existing.push(copy);
    } else {
      copiesByPrinting.set(entry.printingId, [copy]);
    }
  }
  return { entries: kept, copiesByPrinting };
}

export function personalCopiesByCard<
  Copy extends SearchCopy & { printingId: string; groupId: string | null },
>(copies: readonly Copy[], sidesOf: (copy: Copy) => readonly Printing[]): Map<string, Copy[]> {
  const byCard = new Map<string, Copy[]>();
  for (const copy of copies) {
    if (copy.groupId !== null) {
      continue;
    }
    for (const side of sidesOf(copy)) {
      const existing = byCard.get(side.cardId);
      if (existing) {
        existing.push(copy);
      } else {
        byCard.set(side.cardId, [copy]);
      }
    }
  }
  return byCard;
}

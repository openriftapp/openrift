import type { SearchCopy } from "@openrift/shared/search-query/evaluate";
import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import { EMPTY_TRADE_PREFERENCE, stubCopy, stubPrinting } from "@/test/factories";

import { narrowCopyEntries, personalCopiesByCard } from "./list-copy-search";

const bird = stubPrinting({ printingId: "p-pair", side: 1, cardId: "card-bird" });
const gold = stubPrinting({ printingId: "p-pair", side: 2, cardId: "card-gold" });
const jinx = stubPrinting({ printingId: "p-jinx", cardId: "card-jinx" });
const sidesById = new Map<string, readonly Printing[]>([
  ["p-pair", [bird, gold]],
  ["p-jinx", [jinx]],
]);
const sidesOf = (entry: { printingId: string }) => sidesById.get(entry.printingId) ?? [];

function copyEntry(id: string, printingId: string): ListEntryDetailResponse {
  return {
    id,
    listId: "list-1",
    kind: "copy",
    copyId: `copy-${id}`,
    printingId,
    quantity: 1,
    ruleQuantity: 0,
    source: "manual",
    tradeOverride: EMPTY_TRADE_PREFERENCE,
    cardName: printingId,
    setId: "set-1",
    rarity: "common",
    finish: "normal",
    shortCode: "OGN-001",
    language: "EN",
    imageId: null,
    reserved: false,
    onLoan: false,
  };
}

const altered: SearchCopy = {
  condition: null,
  grader: null,
  grade: null,
  isAltered: true,
  isProxy: false,
};
const plain: SearchCopy = { ...altered, isAltered: false };

describe("narrowCopyEntries", () => {
  it("keeps an entry whose copy matches on the back face only", () => {
    const entries = [copyEntry("e-1", "p-pair"), copyEntry("e-2", "p-jinx")];
    const copyById = new Map([
      ["copy-e-1", altered],
      ["copy-e-2", altered],
    ]);

    const result = narrowCopyEntries(
      entries,
      copyById,
      sidesOf,
      (side) => side.cardId === "card-gold",
    );

    expect(result.entries.map((entry) => entry.id)).toEqual(["e-1"]);
    expect(result.copiesByPrinting.get("p-pair")).toEqual([altered]);
  });

  it("drops an entry whose copy the viewer cannot see", () => {
    const entries = [copyEntry("e-1", "p-jinx"), copyEntry("e-2", "p-jinx")];

    const result = narrowCopyEntries(entries, new Map([["copy-e-2", plain]]), sidesOf, () => true);

    expect(result.entries.map((entry) => entry.id)).toEqual(["e-2"]);
  });

  it("groups the kept copies by printing for the grid's own search", () => {
    const entries = [copyEntry("e-1", "p-jinx"), copyEntry("e-2", "p-jinx")];
    const copyById = new Map([
      ["copy-e-1", altered],
      ["copy-e-2", plain],
    ]);

    const result = narrowCopyEntries(entries, copyById, sidesOf, (_side, copy) => copy.isAltered);

    expect(result.copiesByPrinting.get("p-jinx")).toEqual([altered]);
  });
});

describe("personalCopiesByCard", () => {
  it("files a double-sided copy under both cards and skips group copies", () => {
    const pair = stubCopy({ printingId: "p-pair" });
    const grouped = stubCopy({ printingId: "p-jinx", groupId: "group-1" });

    const byCard = personalCopiesByCard([pair, grouped], sidesOf);

    expect(byCard.get("card-bird")).toEqual([pair]);
    expect(byCard.get("card-gold")).toEqual([pair]);
    expect(byCard.has("card-jinx")).toBe(false);
  });
});

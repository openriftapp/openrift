import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import { toCommaSeparated } from "@/features/collections/lib/csv";
import { matchEntries } from "@/features/collections/lib/import-matcher";
import type { ImportEntry } from "@/features/collections/lib/import-parsers";
import { parseImportData } from "@/features/collections/lib/import-parsers";
import { stubPrinting } from "@/test/factories";

import {
  buyLines,
  buyReplaceChanges,
  hasUnreadCondition,
  overStockedPrinting,
  priceFromCell,
  sellLines,
} from "./store-import";
import { buyingCsv, decimalSignOf, sellingCsv } from "./store-list-csv";

const jinx = stubPrinting({ printingId: "p-jinx", cardId: "jinx", shortCode: "OGN-030" });
const catalogOf = (...printings: Printing[]) => ({
  sidesByPrinting: Map.groupBy(printings, (printing) => printing.printingId),
  printingsByCardId: Map.groupBy(printings, (printing) => printing.cardId),
});
const LISTED = "2026-12-29T10:00:00Z";

function matched(entries: ImportEntry[]) {
  return entries.map((entry) => ({
    entry,
    status: "exact" as const,
    resolvedPrinting: jinx,
    candidates: [jinx],
  }));
}

describe("priceFromCell", () => {
  it("reads prices as spreadsheets write them", () => {
    expect(["2,50", "2.5", "€ 3", "4,00 EUR", "$1.25"].map((cell) => priceFromCell(cell))).toEqual([
      250, 250, 300, 400, 125,
    ]);
    expect(priceFromCell(undefined)).toBeNull();
    expect(priceFromCell("on request")).toBeUndefined();
    expect(["1.234,00", "1,234.50", "1'234.5"].map((cell) => priceFromCell(cell))).toEqual([
      123_400, 123_450, 123_450,
    ]);
    expect(priceFromCell("1.234")).toBeUndefined();
  });
});

describe("a downloaded list", () => {
  const selling = [
    {
      printingId: "p-jinx",
      condition: "mint",
      priceCents: 250,
      copyIds: ["a", "b"],
      listedAt: LISTED,
    },
    { printingId: "p-jinx", condition: null, priceCents: null, copyIds: ["c"], listedAt: LISTED },
  ];

  it("comes back unchanged, whether commas or semicolons separate it", () => {
    for (const locale of ["en", "de"]) {
      const csv = sellingCsv(selling, catalogOf(jinx), decimalSignOf(locale));
      const { entries, errors } = parseImportData(toCommaSeparated(`\uFEFF${csv}`));
      expect(errors).toEqual([]);
      expect(sellLines(matched(entries))).toEqual([
        { printingId: "p-jinx", condition: "mint", priceCents: 250, quantity: 2 },
        { printingId: "p-jinx", condition: null, priceCents: null, quantity: 1 },
      ]);
    }
  });

  it("finds a version again that shares its code, finish and language with another", () => {
    const oversized = { ...jinx, printingId: "p-big", size: "oversized" as const };
    const row = { condition: null, priceCents: 9000, copyIds: ["a"], listedAt: LISTED };
    const csv = sellingCsv([{ ...row, printingId: "p-big" }], catalogOf(oversized), ".");
    const [entry] = matchEntries(parseImportData(csv).entries, [jinx, oversized]);
    expect(entry).toMatchObject({ status: "exact", resolvedPrinting: { printingId: "p-big" } });

    const moved = csv.replace("OGN-030", "OGN-031");
    const other = stubPrinting({ printingId: "p-other", cardId: "ahri", shortCode: "OGN-031" });
    const [changed] = matchEntries(parseImportData(moved).entries, [jinx, oversized, other]);
    expect(changed?.resolvedPrinting?.printingId).toBe("p-other");

    const promo = stubPrinting({
      ...jinx,
      printingId: "p-promo",
      markers: [{ id: "m-1", slug: "nexus", label: "Nexus", description: null }],
    });
    const plain = sellingCsv([{ ...row, printingId: "p-jinx" }], catalogOf(jinx), ".");
    const [edited] = matchEntries(parseImportData(plain.replace(",,,EN,", ",,nexus,EN,")).entries, [
      jinx,
      promo,
    ]);
    expect(edited?.resolvedPrinting?.printingId).toBe("p-promo");
  });

  it("keeps any version apart from one version", () => {
    const wanted = { quantity: 4, listedAt: LISTED, cardId: "jinx" };
    const buying = [
      { ...wanted, id: "1", printingId: null, priceCents: 500 },
      { ...wanted, id: "2", printingId: "p-jinx", priceCents: null },
    ];
    const csv = buyingCsv(buying, catalogOf(jinx), ",");
    const lines = buyLines(matched(parseImportData(toCommaSeparated(csv)).entries));
    expect(lines).toEqual([
      { target: { kind: "card", cardId: "jinx" }, quantity: 4, priceCents: 500 },
      { target: { kind: "printing", printingId: "p-jinx" }, quantity: 4, priceCents: null },
    ]);
    expect(buyReplaceChanges(buying, lines)).toEqual({ added: 0, changed: 0, removed: 0 });
    expect(buyReplaceChanges(buying, lines.slice(1))).toMatchObject({ removed: 1 });
  });
});

describe("sellLines", () => {
  it("leaves out proxies and lines nobody matched", () => {
    const [entry] = parseImportData(
      "Card ID,Card Name,Art Variant,Quantity,Proxy\nOGN-030,Jinx,normal,1,Yes",
    ).entries;
    expect(sellLines(matched([entry!]))).toEqual([]);
    expect(
      sellLines([
        {
          entry: { ...entry!, metadata: {} },
          status: "unresolved",
          resolvedPrinting: null,
          candidates: [],
        },
      ]),
    ).toEqual([]);
  });
});

describe("buyLines", () => {
  const line = (csv: string) =>
    parseImportData(`Card ID,Card Name,Finish,Quantity\n${csv}`).entries;

  it("means one version once the line or a person names it", () => {
    const [any] = line(",Jinx,,1");
    const [foil] = line(",Jinx,foil,1");
    const kinds = (entry: ImportEntry, picked?: ReadonlySet<ImportEntry>) =>
      buyLines(matched([entry]), picked).map((row) => row.target.kind);
    expect(kinds(any!)).toEqual(["card"]);
    expect(kinds(any!, new Set([any!]))).toEqual(["printing"]);
    expect(kinds(foil!)).toEqual(["printing"]);
  });
});

describe("checks before an upload", () => {
  it("notices a condition nobody can read, but not a graded card", () => {
    const { entries } = parseImportData(
      "Card ID,Card Name,Quantity,Condition,Grader,Grade\nOGN-030,Jinx,1,Neuwertigst,,\nOGN-030,Jinx,1,,psa,10",
    );
    expect(matched(entries).map((entry) => hasUnreadCondition(entry))).toEqual([true, false]);
  });

  it("counts listed copies only when adding", () => {
    const listed = [
      {
        printingId: "p-jinx",
        condition: null,
        priceCents: 1,
        copyIds: Array.from({ length: 400 }, () => "c"),
        listedAt: LISTED,
      },
    ];
    const lines = [{ printingId: "p-jinx", condition: null, priceCents: 1, quantity: 101 }];
    expect(overStockedPrinting(listed, lines, "add")).toBe("p-jinx");
    expect(overStockedPrinting(listed, lines, "replace")).toBeUndefined();
  });
});

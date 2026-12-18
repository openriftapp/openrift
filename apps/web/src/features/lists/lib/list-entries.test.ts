import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import { EMPTY_TRADE_PREFERENCE, stubPrinting } from "@/test/factories";

import {
  cardCountsBySide,
  collectListPrintings,
  filterEntriesBySource,
  kindToView,
  listQuantityByPrinting,
  listTileCounts,
  proxyPrintEntries,
  resolveCopyMoveTarget,
  resolveEntryPrinting,
  selectableEntryIds,
  selectedCopyIds,
  visibleCopyIds,
} from "./list-entries";

const entryBase = {
  listId: "list-1",
  quantity: 1,
  tradeOverride: EMPTY_TRADE_PREFERENCE,
  source: "manual" as const,
  ruleQuantity: 0,
  cardName: "Test Card",
  cardType: "Unit",
};

const printingFields = {
  setId: "set-1",
  rarity: "common",
  finish: "normal",
  shortCode: "RB1-001",
  language: "EN",
  imageId: null,
};

function cardEntry(id: string, cardId: string): ListEntryDetailResponse {
  return { ...entryBase, id, kind: "card", cardId };
}

function printingEntry(id: string, printingId: string): ListEntryDetailResponse {
  return { ...entryBase, id, kind: "printing", printingId, ...printingFields };
}

function copyEntry(id: string | null, copyId: string, printingId: string): ListEntryDetailResponse {
  return {
    ...entryBase,
    id,
    kind: "copy",
    copyId,
    printingId,
    ...printingFields,
    reserved: false,
    onLoan: false,
  };
}

describe("proxyPrintEntries", () => {
  it("leaves card entries to the language preference and keeps printing and copy editions", () => {
    const entries = [
      { ...cardEntry("e1", "c1"), quantity: 3 },
      { ...printingEntry("e2", "p2"), quantity: 2 },
      copyEntry(null, "copy-1", "p3"),
    ];

    expect(proxyPrintEntries(entries)).toEqual([
      { cardId: "c1", preferredPrintingId: null, quantity: 3 },
      { printingId: "p2", quantity: 2 },
      { printingId: "p3", quantity: 1 },
    ]);
  });
});

describe("kindToView", () => {
  it("maps each list kind to its view mode", () => {
    expect(kindToView("card")).toBe("cards");
    expect(kindToView("printing")).toBe("printings");
    expect(kindToView("copy")).toBe("copies");
  });
});

describe("resolveEntryPrinting", () => {
  const printing = stubPrinting({ printingId: "p1", cardId: "c1" });
  const printingsById: Record<string, Printing> = { p1: printing };
  const printingsByCardId = new Map([["c1", [printing]]]);

  it("resolves printing entries by printingId", () => {
    expect(resolveEntryPrinting(printingEntry("e1", "p1"), printingsById, printingsByCardId)).toBe(
      printing,
    );
  });

  it("resolves copy entries by the underlying printingId", () => {
    expect(
      resolveEntryPrinting(copyEntry("e1", "copy-1", "p1"), printingsById, printingsByCardId),
    ).toBe(printing);
  });

  it("resolves card entries to the card's first printing", () => {
    expect(resolveEntryPrinting(cardEntry("e1", "c1"), printingsById, printingsByCardId)).toBe(
      printing,
    );
  });

  it("returns undefined when nothing resolves", () => {
    expect(
      resolveEntryPrinting(printingEntry("e1", "missing"), printingsById, printingsByCardId),
    ).toBeUndefined();
    expect(
      resolveEntryPrinting(cardEntry("e1", "missing"), printingsById, printingsByCardId),
    ).toBeUndefined();
  });
});

describe("collectListPrintings", () => {
  const printingA = stubPrinting({ printingId: "pa", cardId: "ca" });
  const printingB = stubPrinting({ printingId: "pb", cardId: "cb" });
  const printingsById: Record<string, Printing> = { pa: printingA, pb: printingB };
  const printingsByCardId = new Map([
    ["ca", [printingA]],
    ["cb", [printingB]],
  ]);

  it("returns empty results for no entries", () => {
    const { listPrintings, entriesBySideKey } = collectListPrintings(
      [],
      printingsById,
      printingsByCardId,
    );
    expect(listPrintings).toEqual([]);
    expect(entriesBySideKey.size).toBe(0);
  });

  it("lists both sides of a double-sided printing entry once", () => {
    const front = stubPrinting({ printingId: "pa", side: 1, cardId: "ca" });
    const back = stubPrinting({ printingId: "pa", side: 2, cardId: "gold" });
    const entry = printingEntry("e1", "pa");
    const { listPrintings, entriesBySideKey } = collectListPrintings(
      [entry],
      { pa: front },
      printingsByCardId,
      new Map([["pa", [front, back]]]),
    );
    expect(listPrintings).toEqual([front, back]);
    expect(entriesBySideKey.get("pa")).toEqual([entry]);
  });

  it("keeps card entries for both cards of one double-sided printing apart", () => {
    const front = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
    const back = stubPrinting({ printingId: "pair", side: 2, cardId: "gold" });
    const bird = cardEntry("e1", "bird");
    const gold = cardEntry("e2", "gold");
    const { listPrintings, entriesBySideKey } = collectListPrintings(
      [bird, gold],
      { pair: front },
      new Map([
        ["bird", [front]],
        ["gold", [back]],
      ]),
    );
    expect(listPrintings).toEqual([front, back]);
    expect(entriesBySideKey.get("pair")).toEqual([bird]);
    expect(entriesBySideKey.get("pair:2")).toEqual([gold]);
  });

  it("dedupes printings and groups entries per printing in entry order", () => {
    const first = printingEntry("e1", "pa");
    const second = copyEntry("e2", "copy-1", "pa");
    const third = printingEntry("e3", "pb");
    const { listPrintings, entriesBySideKey } = collectListPrintings(
      [first, second, third],
      printingsById,
      printingsByCardId,
    );
    expect(listPrintings).toEqual([printingA, printingB]);
    expect(entriesBySideKey.get("pa")).toEqual([first, second]);
    expect(entriesBySideKey.get("pb")).toEqual([third]);
  });

  it("skips entries whose printing cannot be resolved", () => {
    const resolvable = cardEntry("e1", "ca");
    const unresolvable = printingEntry("e2", "missing");
    const { listPrintings, entriesBySideKey } = collectListPrintings(
      [resolvable, unresolvable],
      printingsById,
      printingsByCardId,
    );
    expect(listPrintings).toEqual([printingA]);
    expect(entriesBySideKey.size).toBe(1);
  });
});

describe("listQuantityByPrinting", () => {
  const printingA = stubPrinting({ printingId: "pa", cardId: "ca" });
  const printingB = stubPrinting({ printingId: "pb", cardId: "cb" });
  const printingsById: Record<string, Printing> = { pa: printingA, pb: printingB };
  const printingsByCardId = new Map([
    ["ca", [printingA]],
    ["cb", [printingB]],
  ]);

  it("counts a card entry on the card's first printing", () => {
    const entry = { ...cardEntry("e1", "ca"), quantity: 3 };
    expect(listQuantityByPrinting([entry], printingsById, printingsByCardId)).toEqual({ pa: 3 });
  });

  it("sums several copy entries on one printing", () => {
    const entries = [copyEntry("e1", "c1", "pa"), copyEntry("e2", "c2", "pa")];
    expect(listQuantityByPrinting(entries, printingsById, printingsByCardId)).toEqual({ pa: 2 });
  });

  it("counts a double-sided printing entry once", () => {
    const front = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
    const entry = { ...printingEntry("e1", "pair"), quantity: 2 };
    expect(listQuantityByPrinting([entry], { pair: front }, new Map())).toEqual({ pair: 2 });
  });

  it("skips entries whose printing cannot be resolved", () => {
    expect(
      listQuantityByPrinting([printingEntry("e1", "missing")], printingsById, printingsByCardId),
    ).toEqual({});
  });
});

describe("listTileCounts", () => {
  const front = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
  const back = stubPrinting({ printingId: "pair", side: 2, cardId: "gold" });
  const birdFoil = stubPrinting({ printingId: "bird-foil", cardId: "bird" });

  it("keeps the two cards of one double-sided printing apart", () => {
    const bird = { ...cardEntry("e1", "bird"), quantity: 1 };
    const gold = { ...cardEntry("e2", "gold"), quantity: 3 };
    const { quantity } = listTileCounts(
      "card",
      [front, back],
      [bird, gold],
      new Map(),
      [front, back, birdFoil],
      undefined,
    );
    expect(quantity).toEqual({ pair: 1, "pair:2": 3 });
  });

  it("totals a card list's owned copies across every printing of the card", () => {
    const { owned } = listTileCounts(
      "card",
      [front, back],
      [],
      new Map(),
      [front, back, birdFoil],
      { "bird-foil": 2, pair: 1 },
    );
    expect(owned).toEqual({ pair: 3, "pair:2": 1 });
  });

  it("keeps printing-level owned counts on a printing list", () => {
    const ownedCounts = { pair: 1 };
    const { owned } = listTileCounts("printing", [front], [], new Map(), [front], ownedCounts);
    expect(owned).toBe(ownedCounts);
  });
});

describe("cardCountsBySide", () => {
  const front = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
  const back = stubPrinting({ printingId: "pair", side: 2, cardId: "gold" });
  const birdFoil = stubPrinting({ printingId: "bird-foil", cardId: "bird" });

  it("gives an unlisted back side zero instead of the front side's count", () => {
    const bird = { ...cardEntry("e1", "bird"), quantity: 3 };
    const { quantity, owned } = cardCountsBySide([front, back], [bird], [front, back, birdFoil], {
      "bird-foil": 2,
    });
    expect(quantity).toEqual({ pair: 3, "pair:2": 0 });
    expect(owned).toEqual({ pair: 2, "pair:2": 0 });
  });

  it("gives every catalog printing of a listed card the card's quantity, per side", () => {
    const gold = { ...cardEntry("e1", "gold"), quantity: 3 };
    const catalog = [front, back, birdFoil];
    expect(cardCountsBySide(catalog, [gold], catalog, undefined).quantity).toEqual({
      pair: 0,
      "pair:2": 3,
      "bird-foil": 0,
    });
  });
});

describe("filterEntriesBySource", () => {
  const manual = { source: "manual" as const };
  const rule = { source: "rule" as const };
  const both = { source: "both" as const };
  const entries = [manual, rule, both];

  it("keeps everything when no source is selected", () => {
    expect(filterEntriesBySource(entries, [])).toEqual(entries);
  });

  it("keeps manual entries and rule-confirmed manual entries for Manual", () => {
    expect(filterEntriesBySource(entries, ["manual"])).toEqual([manual, both]);
  });

  it("keeps rule entries and rule-confirmed manual entries for From rule", () => {
    expect(filterEntriesBySource(entries, ["rule"])).toEqual([rule, both]);
  });
});

describe("selectableEntryIds", () => {
  const first = copyEntry("e1", "copy-1", "pa");
  const ruleProduced = copyEntry(null, "copy-2", "pb");
  const second = copyEntry("e3", "copy-3", "pc");

  it("returns one id per tile, in display order", () => {
    const items = [
      { id: "e1", printing: stubPrinting({ printingId: "pa" }) },
      { id: "e3", printing: stubPrinting({ printingId: "pc" }) },
    ];
    const entryByItemId = new Map([
      ["e1", first],
      ["e3", second],
    ]);
    expect(selectableEntryIds(items, entryByItemId)).toEqual(["e1", "e3"]);
  });

  it("gives rule-produced entries a tile-scoped id", () => {
    const items = [
      { id: "e1", printing: stubPrinting({ printingId: "pa" }) },
      { id: "copy-2", printing: stubPrinting({ printingId: "pb" }) },
    ];
    const entryByItemId = new Map([
      ["e1", first],
      ["copy-2", ruleProduced],
    ]);
    expect(selectableEntryIds(items, entryByItemId)).toEqual(["e1", "rule:copy-2"]);
  });

  it("returns one id for both side tiles of a double-sided entry", () => {
    const pairEntry = printingEntry("e9", "pair");
    const ruleEntry = { ...printingEntry("x", "rule-pair"), id: null };
    const items = [
      { id: "pair", printing: stubPrinting({ printingId: "pair", side: 1 }) },
      { id: "pair:2", printing: stubPrinting({ printingId: "pair", side: 2 }) },
      { id: "rule-pair", printing: stubPrinting({ printingId: "rule-pair", side: 1 }) },
      { id: "rule-pair:2", printing: stubPrinting({ printingId: "rule-pair", side: 2 }) },
    ];
    const entryByItemId = new Map([
      ["pair", pairEntry],
      ["pair:2", pairEntry],
      ["rule-pair", ruleEntry],
      ["rule-pair:2", ruleEntry],
    ]);
    expect(selectableEntryIds(items, entryByItemId)).toEqual(["e9", "rule:rule-pair"]);
  });

  it("skips tiles with no entry behind them", () => {
    const items = [{ id: "pz", printing: stubPrinting({ printingId: "pz" }) }];
    expect(selectableEntryIds(items, new Map())).toEqual([]);
  });

  it("returns nothing for an empty grid", () => {
    expect(selectableEntryIds([], new Map())).toEqual([]);
  });
});

describe("resolveCopyMoveTarget", () => {
  const selectable = copyEntry("e1", "copy-1", "pa");
  const alsoSelectable = copyEntry("e2", "copy-2", "pb");
  const ruleProduced = copyEntry(null, "copy-3", "pa");
  const entryByItemId = new Map([
    ["i1", selectable],
    ["i2", alsoSelectable],
    ["i3", ruleProduced],
  ]);

  it("targets just the clicked copy when nothing is selected", () => {
    expect(resolveCopyMoveTarget(entryByItemId, new Set(), "copy-1")).toEqual(["copy-1"]);
  });

  it("targets just the clicked copy when the selection does not contain it", () => {
    expect(resolveCopyMoveTarget(entryByItemId, new Set(["e2"]), "copy-1")).toEqual(["copy-1"]);
  });

  it("widens to the whole selection when the clicked copy is part of it", () => {
    const target = resolveCopyMoveTarget(entryByItemId, new Set(["e1", "e2"]), "copy-1");
    expect(target).toEqual(["copy-1", "copy-2"]);
  });

  it("carries a selected rule-produced copy along", () => {
    const target = resolveCopyMoveTarget(entryByItemId, new Set(["e1", "rule:i3"]), "copy-1");
    expect(target).toEqual(["copy-1", "copy-3"]);
  });

  it("drops selected entries that have no copy behind them", () => {
    const mixed = new Map([
      ["i1", selectable],
      ["i9", cardEntry("e9", "ca")],
    ]);
    expect(resolveCopyMoveTarget(mixed, new Set(["e1", "e9"]), "copy-1")).toEqual(["copy-1"]);
  });

  it("falls back to the clicked copy when it is not on the list at all", () => {
    expect(resolveCopyMoveTarget(entryByItemId, new Set(["e1"]), "copy-unknown")).toEqual([
      "copy-unknown",
    ]);
  });
});

describe("selectedCopyIds", () => {
  const entryByItemId = new Map([
    ["i1", copyEntry("e1", "copy-1", "pa")],
    ["i2", copyEntry("e2", "copy-2", "pb")],
    ["i3", copyEntry(null, "copy-3", "pa")],
    ["i9", cardEntry("e9", "ca")],
  ]);

  it("maps selected entries to their copy ids in grid order", () => {
    expect(selectedCopyIds(entryByItemId, new Set(["e2", "e1"]))).toEqual(["copy-1", "copy-2"]);
  });

  it("includes rule-produced copies in the selection", () => {
    expect(selectedCopyIds(entryByItemId, new Set(["e1", "rule:i3"]))).toEqual([
      "copy-1",
      "copy-3",
    ]);
  });

  it("skips selected entries without a copy and returns nothing for an empty selection", () => {
    expect(selectedCopyIds(entryByItemId, new Set(["e9"]))).toEqual([]);
    expect(selectedCopyIds(entryByItemId, new Set())).toEqual([]);
  });
});

describe("visibleCopyIds", () => {
  const pa = stubPrinting({ printingId: "pa" });
  const entryByItemId = new Map([
    ["i1", copyEntry("e1", "copy-1", "pa")],
    ["i2", copyEntry(null, "copy-2", "pa")],
    ["i3", copyEntry("e3", "copy-3", "pa")],
  ]);

  it("returns the copies of the shown items only, so filters narrow it", () => {
    const items = [
      { id: "i1", printing: pa },
      { id: "i2", printing: pa },
    ];
    expect(visibleCopyIds(items, entryByItemId)).toEqual(["copy-1", "copy-2"]);
  });

  it("dedupes a copy shown on two tiles", () => {
    const items = [
      { id: "i1", printing: pa },
      { id: "i1", printing: pa },
    ];
    expect(visibleCopyIds(items, entryByItemId)).toEqual(["copy-1"]);
  });

  it("ignores items with no copy entry behind them", () => {
    const items = [{ id: "unknown", printing: pa }];
    expect(visibleCopyIds(items, entryByItemId)).toEqual([]);
    expect(visibleCopyIds([], entryByItemId)).toEqual([]);
  });
});

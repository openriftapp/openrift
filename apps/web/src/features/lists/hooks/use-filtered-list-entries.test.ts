import type { CopyResponse } from "@openrift/shared/types/api/collection";
import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";
import { renderHook } from "@testing-library/react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as OwnedCopySearch from "@/features/collections/hooks/use-owned-copy-search";
import { EMPTY_TRADE_PREFERENCE, stubCopy, stubPrinting } from "@/test/factories";

vi.mock("@/hooks/use-viewer-legality", () => ({
  useViewerLegality: () => ({ windows: [] }),
  useGlobalLegality: () => ({ windows: [] }),
}));

// "Vi" has a normal and a foil printing so the card-kind resolution path
// has more than one candidate to pick from.
const viNormal = stubPrinting({ printingId: "p-vi", cardId: "card-vi", card: { name: "Vi" } });
const viFoil = stubPrinting({
  printingId: "p-vi-foil",
  cardId: "card-vi",
  finish: "foil",
  card: { name: "Vi" },
});
const jinx = stubPrinting({ printingId: "p-jinx", cardId: "card-jinx", card: { name: "Jinx" } });
const bird = stubPrinting({
  printingId: "p-pair",
  side: 1,
  cardId: "card-bird",
  card: { name: "Bird" },
});
const gold = stubPrinting({
  printingId: "p-pair",
  side: 2,
  cardId: "card-gold",
  card: { name: "Gold" },
});

vi.mock("@/features/cards/hooks/use-cards", () => ({
  useCards: () => ({
    allPrintings: [viNormal, viFoil, jinx, bird, gold],
    printingsById: {
      [viNormal.printingId]: viNormal,
      [viFoil.printingId]: viFoil,
      [jinx.printingId]: jinx,
      [bird.printingId]: bird,
    },
    sidesByPrinting: new Map<string, Printing[]>([["p-pair", [bird, gold]]]),
    printingsByCardId: new Map<string, Printing[]>([
      ["card-vi", [viNormal, viFoil]],
      ["card-jinx", [jinx]],
      ["card-bird", [bird]],
      ["card-gold", [gold]],
    ]),
    sets: [],
  }),
}));

vi.mock("@/hooks/use-keyword-reverse-map", () => ({
  useKeywordReverseMap: () => new Map<string, string[]>(),
}));

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({ orders: { rarities: [] }, labels: {} }),
}));

vi.mock("@/features/cards/hooks/use-catalog-search-vocabulary", () => ({
  useCatalogSearchVocabulary: () => ({}),
}));

vi.mock("@/hooks/use-session", () => ({
  useSession: () => ({ data: { user: { id: "user-1" } } }),
}));

vi.mock("@/features/collections/hooks/use-owned-count", () => ({
  useOwnedCount: () => ({ data: { "p-vi-foil": 1 } }),
}));

let viewerCopies: CopyResponse[] = [];
vi.mock("@/features/collections/hooks/use-owned-copy-search", async (importOriginal) => ({
  ...(await importOriginal<typeof OwnedCopySearch>()),
  useViewerCopies: (enabled: boolean) => (enabled ? viewerCopies : undefined),
  useConditionOrder: () => ["mint", "near-mint", "excellent", "light-played"],
}));

vi.mock("@/features/cards/hooks/use-prices", () => ({
  usePrices: () => ({ get: () => undefined }),
}));

const { useFilteredListEntries } = await import("./use-filtered-list-entries");
const { FilterSearchProvider } = await import("@/features/cards/hooks/use-filter-search");

const baseEntry = {
  listId: "list-1",
  ruleQuantity: 0,
  source: "manual",
  quantity: 1,
  tradeOverride: EMPTY_TRADE_PREFERENCE,
} as const;

function printingFields(printing: Printing) {
  return {
    setId: printing.setId,
    rarity: printing.rarity,
    finish: printing.finish,
    shortCode: printing.shortCode,
    language: printing.language,
    imageId: null,
  };
}

function cardEntry(id: string, cardId: string, cardName: string): ListEntryDetailResponse {
  return { ...baseEntry, id, kind: "card", cardId, cardName };
}

function printingEntry(id: string, printing: Printing, printingId?: string) {
  return {
    ...baseEntry,
    id,
    kind: "printing",
    printingId: printingId ?? printing.printingId,
    cardName: printing.card.name,
    ...printingFields(printing),
  } satisfies ListEntryDetailResponse;
}

function copyEntry(id: string, printing: Printing): ListEntryDetailResponse {
  return {
    ...printingEntry(id, printing),
    kind: "copy",
    copyId: `copy-${id}`,
    reserved: false,
    onLoan: false,
  };
}

function renderFiltered(
  entries: readonly ListEntryDetailResponse[],
  search: Record<string, unknown> = {},
) {
  const kind = entries[0]?.kind ?? "card";
  return renderHook(() => useFilteredListEntries(kind, entries), {
    wrapper: ({ children }) => createElement(FilterSearchProvider, { value: search }, children),
  });
}

const idsOf = (entries: readonly ListEntryDetailResponse[]) => entries.map((entry) => entry.id);

describe("useFilteredListEntries", () => {
  beforeEach(() => {
    viewerCopies = [];
  });

  it("keeps only rule-added entries under the From rule source filter", () => {
    const manual = cardEntry("e-vi", "card-vi", "Vi");
    const rule = { ...cardEntry("e-jinx", "card-jinx", "Jinx"), source: "rule" as const };

    const { result } = renderFiltered([manual, rule], { entrySource: ["rule"] });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-jinx"]);
  });

  it("keeps entries the list holds at least the Copies minimum of", () => {
    const one = cardEntry("e-vi", "card-vi", "Vi");
    const three = { ...cardEntry("e-jinx", "card-jinx", "Jinx"), quantity: 3 };

    const { result } = renderFiltered([one, three], { ownedCountMin: 2 });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-jinx"]);
  });

  it("judges ownership across every printing of a card on a card list", () => {
    const viEntry = cardEntry("e-vi", "card-vi", "Vi");
    const jinxEntry = cardEntry("e-jinx", "card-jinx", "Jinx");

    const { result } = renderFiltered([viEntry, jinxEntry], { owned: ["none"] });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-jinx"]);
  });

  it("keeps every entry and reports no active filters when the URL carries none", () => {
    const entries = [printingEntry("e-1", viNormal), printingEntry("e-2", jinx)];

    const { result } = renderFiltered(entries);

    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.filteredEntries).toEqual(entries);
  });

  it("drops entries whose card does not match the search text", () => {
    const entries = [printingEntry("e-1", viNormal), printingEntry("e-2", jinx)];

    const { result } = renderFiltered(entries, { q: "Jinx" });

    expect(result.current.hasActiveFilters).toBe(true);
    expect(idsOf(result.current.filteredEntries)).toEqual(["e-2"]);
  });

  it("applies a printing-level filter to the entry's own printing", () => {
    const entries = [printingEntry("e-1", viNormal), printingEntry("e-2", viFoil)];

    const { result } = renderFiltered(entries, { finishes: ["foil"] });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-2"]);
  });

  it("filters a card-kind entry through the card's first catalog printing", () => {
    const entries = [cardEntry("e-1", "card-vi", "Vi"), cardEntry("e-2", "card-jinx", "Jinx")];

    const { result } = renderFiltered(entries, { q: "Vi" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-1"]);
  });

  it("keeps every copy of a surviving printing", () => {
    const entries = [
      copyEntry("e-1", viNormal),
      copyEntry("e-2", viNormal),
      copyEntry("e-3", jinx),
    ];

    const { result } = renderFiltered(entries, { q: "Vi" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-1", "e-2"]);
  });

  it("keeps a double-sided entry once when its second card matches", () => {
    const entries = [
      printingEntry("e-1", bird),
      copyEntry("e-2", bird),
      printingEntry("e-3", jinx),
    ];

    const { result } = renderFiltered(entries, { q: "Gold" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-1", "e-2"]);
  });

  it("drops entries whose printing is missing from the catalog", () => {
    const entries = [printingEntry("e-1", jinx, "p-gone"), printingEntry("e-2", jinx)];

    const { result } = renderFiltered(entries, { q: "Jinx" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-2"]);
  });

  it("returns nothing when the filters match no entry on the list", () => {
    const entries = [printingEntry("e-1", viNormal)];

    const { result } = renderFiltered(entries, { q: "Ekko" });

    expect(result.current.filteredEntries).toEqual([]);
  });

  it("keeps only the copies on a tradelist that are themselves altered", () => {
    const entries = [
      copyEntry("e-1", viNormal),
      copyEntry("e-2", viNormal),
      copyEntry("e-3", jinx),
    ];
    viewerCopies = [
      stubCopy({ id: "copy-e-1", printingId: "p-vi", isAltered: true }),
      stubCopy({ id: "copy-e-2", printingId: "p-vi" }),
      stubCopy({ id: "copy-e-3", printingId: "p-jinx" }),
    ];

    const { result } = renderFiltered(entries, { q: "copy:altered" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-1"]);
  });

  it("needs one tradelist copy to pass every copy clause", () => {
    const entries = [
      copyEntry("e-1", viNormal),
      copyEntry("e-2", viNormal),
      copyEntry("e-3", jinx),
    ];
    viewerCopies = [
      stubCopy({ id: "copy-e-1", printingId: "p-vi", condition: "near-mint", isAltered: true }),
      stubCopy({ id: "copy-e-2", printingId: "p-vi", condition: "light-played" }),
      stubCopy({ id: "copy-e-3", printingId: "p-jinx", condition: "mint" }),
    ];

    const { result } = renderFiltered(entries, { q: "cond>=near-mint -copy:altered" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-3"]);
  });

  it("matches a printing list against the viewer's own copies", () => {
    const entries = [printingEntry("e-1", viNormal), printingEntry("e-2", jinx)];
    viewerCopies = [stubCopy({ printingId: "p-jinx", isAltered: true })];

    const { result } = renderFiltered(entries, { q: "copy:altered" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-2"]);
  });

  it("matches a card list against copies of any printing of the card", () => {
    const entries = [cardEntry("e-vi", "card-vi", "Vi"), cardEntry("e-jinx", "card-jinx", "Jinx")];
    viewerCopies = [stubCopy({ printingId: "p-vi-foil", isAltered: true })];

    const { result } = renderFiltered(entries, { q: "copy:altered" });

    expect(idsOf(result.current.filteredEntries)).toEqual(["e-vi"]);
  });
});

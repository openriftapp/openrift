import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import { renderHook } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createListEntriesStore,
  ListEntriesStoreContext,
} from "@/features/lists/stores/list-entries-store";
import { EMPTY_TRADE_PREFERENCE, stubPrinting } from "@/test/factories";

import { useListEntryBrowserData } from "./use-list-entry-browser-data";

const viNormal = stubPrinting({ printingId: "p-vi", cardId: "card-vi", card: { name: "Vi" } });
const viFoil = stubPrinting({ printingId: "p-vi-foil", cardId: "card-vi", card: { name: "Vi" } });
const jinx = stubPrinting({ printingId: "p-jinx", cardId: "card-jinx", card: { name: "Jinx" } });

vi.mock("@/features/cards/hooks/use-cards", () => ({
  useCards: () => ({
    allPrintings: [viNormal, viFoil, jinx],
    printingsById: { "p-vi": viNormal, "p-vi-foil": viFoil, "p-jinx": jinx },
    printingsByCardId: new Map([
      ["card-vi", [viNormal, viFoil]],
      ["card-jinx", [jinx]],
    ]),
    sets: [],
    sidesByPrinting: new Map(),
  }),
}));

const cardDataCalls: Record<string, unknown>[] = [];
vi.mock("@/features/cards/hooks/use-card-data", () => ({
  useCardData: (params: Record<string, unknown>) => {
    cardDataCalls.push(params);
    return {
      sortedCards: [],
      printingsByCardId: new Map(),
      priceRangeByCardId: undefined,
      availableFilters: {},
      availableLanguages: [],
      filterCounts: {},
      setDisplayLabel: () => "",
      totalUniqueCards: 0,
      filteredCount: 0,
      searchAlternatives: [],
    };
  },
}));

let filterValues: {
  ownedFilter: string[];
  ownedCountMin: number | null;
  entrySource: string[];
};
vi.mock("@/features/cards/hooks/use-card-filters", () => ({
  useFilterValues: () => ({
    filters: {
      ownedFilter: filterValues.ownedFilter,
      ownedCountMin: filterValues.ownedCountMin,
      ownedCountMax: null,
    },
    filterState: { entrySource: filterValues.entrySource },
    sortBy: "name",
    sortDir: "asc",
    groupBy: "none",
    groupDir: "asc",
    hasActiveFilters: false,
  }),
}));

vi.mock("@/features/collections/hooks/use-owned-count", () => ({
  useOwnedCount: () => ({ data: { "p-vi-foil": 2 } }),
}));

vi.mock("@/features/cards/hooks/use-card-thumbnail-display", () => ({
  useCardThumbnailDisplay: () => ({ favoriteMarketplace: "cardtrader", prices: undefined }),
}));

const { listCopySearch, personalCopySearch } = vi.hoisted(() => ({
  listCopySearch: { conditionOrder: ["list"] },
  personalCopySearch: { conditionOrder: ["personal"] },
}));
vi.mock("@/features/lists/hooks/use-list-copy-search", () => ({
  useListCopySearch: ({ entries }: { entries: readonly ListEntryDetailResponse[] }) => ({
    entries,
    list: listCopySearch,
    personal: personalCopySearch,
  }),
}));

vi.mock("@/hooks/use-session", () => ({
  useSession: () => ({ data: { user: { id: "user-1" } } }),
}));

vi.mock("@/hooks/use-enums", () => ({
  useChannelRegistry: () => [],
}));

vi.mock("@/hooks/use-display-languages", () => ({
  useDisplayLanguages: () => [],
}));

function cardEntry(
  id: string,
  cardId: string,
  source: "manual" | "rule",
  quantity: number,
): ListEntryDetailResponse {
  return {
    id,
    listId: "list-1",
    kind: "card",
    cardId,
    quantity,
    ruleQuantity: source === "rule" ? quantity : 0,
    source,
    tradeOverride: EMPTY_TRADE_PREFERENCE,
    cardName: cardId,
  };
}

const entries = [
  cardEntry("e-vi", "card-vi", "manual", 1),
  cardEntry("e-jinx", "card-jinx", "rule", 3),
];

function listViewCall(showLibrary = false) {
  const store = createListEntriesStore();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(ListEntriesStoreContext, { value: store }, children);
  const { result } = renderHook(
    () => useListEntryBrowserData({ kind: "card", entries, showLibrary }),
    { wrapper },
  );
  return { call: cardDataCalls.at(-2) ?? {}, result: result.current };
}

describe("useListEntryBrowserData", () => {
  beforeEach(() => {
    cardDataCalls.length = 0;
    filterValues = { ownedFilter: [], ownedCountMin: null, entrySource: [] };
  });

  it("narrows the grid to manual entries and keeps the list totals whole", () => {
    filterValues.entrySource = ["manual"];
    const { call, result } = listViewCall();
    expect((call.allPrintings as { cardId: string }[]).map((p) => p.cardId)).toEqual(["card-vi"]);
    expect(result.totalUniqueCards).toBe(2);
    expect(result.entrySourceAvailable).toBe(true);
  });

  it("filters the Copies range on list quantity per tile", () => {
    filterValues.ownedCountMin = 2;
    const { call, result } = listViewCall();
    expect(call.copiesCountByPrinting).toEqual({ "p-vi": 1, "p-jinx": 3 });
    expect(call.countBucketBy).toBe("printing");
    expect(result.copiesCountMax).toBe(3);
  });

  it("filters library tiles on per-card list quantity", () => {
    filterValues.ownedCountMin = 2;
    listViewCall(true);
    const libraryCall = cardDataCalls.at(-1) ?? {};
    expect(libraryCall.copiesCountByPrinting).toEqual({ "p-vi": 1, "p-vi-foil": 1, "p-jinx": 3 });
    expect(libraryCall.countBucketBy).toBe("printing");
  });

  it("counts a card owned in another printing as owned on a card list", () => {
    filterValues.ownedFilter = ["none"];
    const { call } = listViewCall();
    expect(call.ownedCountByPrinting).toEqual({ "p-vi": 2, "p-jinx": 0 });
  });

  it("searches the list grid through its own copies and the library through personal ones", () => {
    listViewCall(true);
    expect(cardDataCalls.at(-2)?.copySearch).toBe(listCopySearch);
    expect(cardDataCalls.at(-1)?.copySearch).toBe(personalCopySearch);
  });
});

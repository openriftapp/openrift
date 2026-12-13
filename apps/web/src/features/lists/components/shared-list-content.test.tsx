import type { PublicListDetailResponse } from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";
import type * as ReactRouter from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EMPTY_TRADE_PREFERENCE, stubPrinting } from "@/test/factories";
import { createStoreResetter } from "@/test/store-helpers";

// Two catalog printings of the same card; only the first is on the list.
const printingOnList = stubPrinting({ printingId: "printing-1", cardId: "card-1" });
const printingOffList = stubPrinting({ printingId: "printing-2", cardId: "card-1" });

function mutationStub() {
  return { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, variables: undefined };
}

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  useRouter: () => ({ buildLocation: () => ({ href: "/cards/stub" }) }),
}));

vi.mock("@/hooks/use-hydrated", () => ({
  useHydrated: () => true,
}));

vi.mock("@/hooks/use-is-mobile", () => ({
  useIsMobile: () => false,
}));

vi.mock("@/features/cards/hooks/use-cards", () => ({
  useCards: () => ({
    allPrintings: [printingOnList, printingOffList],
    printingsById: {
      [printingOnList.printingId]: printingOnList,
      [printingOffList.printingId]: printingOffList,
    },
    printingsByCardId: new Map([["card-1", [printingOnList, printingOffList]]]),
    sets: [],
  }),
}));

vi.mock("@/features/cards/hooks/use-card-data", () => ({
  useCardData: () => ({
    sortedCards: [printingOnList],
    printingsByCardId: new Map([["card-1", [printingOnList]]]),
    priceRangeByCardId: undefined,
    availableFilters: {},
    availableLanguages: [],
    filterCounts: {},
    setDisplayLabel: () => "",
    totalUniqueCards: 1,
    filteredCount: 1,
  }),
}));

vi.mock("@/features/cards/hooks/use-card-filters", () => ({
  useFilterValues: () => ({
    filters: { ownedFilter: [], ownedCountMin: null, ownedCountMax: null },
    filterState: { entrySource: [] },
    sortBy: "name",
    sortDir: "asc",
    groupBy: "none",
    groupDir: "asc",
    hasActiveFilters: false,
  }),
  useFilterActions: () => ({ setSearch: vi.fn() }),
}));

let userTrades: { items: unknown[] } | undefined;
const setTradeQuantity = mutationStub();

vi.mock("@/features/groups/hooks/use-card-trades", () => ({
  useUserTrades: () => ({ data: userTrades }),
  useSetTradeQuantity: () => setTradeQuantity,
  useCancelTrade: () => mutationStub(),
}));

vi.mock("@/features/collections/hooks/use-copies", () => ({
  useCopies: () => ({ data: undefined }),
}));

vi.mock("@/hooks/use-enums", () => ({
  useChannelRegistry: () => new Map(),
}));

vi.mock("@/hooks/use-keyword-reverse-map", () => ({
  useKeywordReverseMap: () => new Map(),
}));

vi.mock("@/features/collections/hooks/use-owned-count", () => ({
  useOwnedCount: () => ({ data: undefined }),
  useOwnedCountsForPrintings: () => ({ data: undefined }),
}));

vi.mock("@/hooks/use-session", () => ({
  useSession: () => ({ data: null }),
}));

vi.mock("@/features/groups/hooks/use-wish-entries", () => ({
  useWishEntries: () => ({ entriesForPrinting: () => [], entriesForCopy: () => [] }),
}));

vi.mock("@/features/cards/hooks/use-card-thumbnail-display", () => ({
  useCardThumbnailDisplay: () => ({ favoriteMarketplace: null, prices: undefined }),
}));

vi.mock("@/features/cards/components/card-browser-filter-scaffold", () => ({
  CardBrowserFilterProvider: ({ children }: { children?: unknown }) => children as never,
  BrowserToolbar: () => null,
  BrowserActiveFilters: () => null,
}));

// Stands in for the virtualised grid, rendering rightPane plus per-item cells.
vi.mock("@/features/cards/components/card-viewer", async () => {
  const { cloneElement } = await import("react");
  return {
    CardViewer: ({
      items,
      renderCard,
      rightPane,
      table,
    }: {
      items: { id: string; printing: Printing }[];
      renderCard: (item: { id: string; printing: Printing }, ctx: unknown) => React.ReactNode;
      rightPane?: unknown;
      table?: { actionsCell?: React.ReactElement<{ printing?: Printing; itemId?: string }> };
    }) => (
      <div>
        {rightPane as never}
        {items.map((item) => (
          <div key={item.id}>
            {renderCard(item, {
              isSelected: false,
              isFlashing: false,
              cardWidth: 200,
              priority: false,
            })}
            {table?.actionsCell
              ? cloneElement(table.actionsCell, { printing: item.printing, itemId: item.id })
              : null}
          </div>
        ))}
      </div>
    ),
  };
});

vi.mock("@/features/cards/components/card-cell", () => ({
  CardCell: ({ strip }: { strip?: unknown }) => <div>{strip as never}</div>,
}));

vi.mock("@/features/cards/components/selection-detail-pane", () => ({
  SelectionDetailPane: ({ printingsByCardId }: { printingsByCardId: Map<string, unknown[]> }) => (
    <div>Detail pane printings: {printingsByCardId.get("card-1")?.length ?? 0}</div>
  ),
}));

vi.mock("@/features/cards/components/selection-detail-overlays", () => ({
  SelectionDetailOverlays: () => null,
}));

vi.mock("@/features/lists/components/list-header", () => ({
  ListHeader: () => null,
}));

vi.mock("@/features/groups/components/trade-proposal-dialog", () => ({
  TradeProposalDialog: () => null,
}));

const { SharedListContent } = await import("./shared-list-content");
const { FilterSearchProvider } = await import("@/features/cards/hooks/use-filter-search");
const { useSelectionStore } = await import("@/stores/selection-store");

const resetSelectionStore = createStoreResetter(useSelectionStore);

const printingKindList: PublicListDetailResponse = {
  list: {
    id: "list-1",
    name: "Shared tradelist",
    kind: "printing",
    intent: "trade",
    tradeDefaults: EMPTY_TRADE_PREFERENCE,
    currency: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  entries: [
    {
      id: "entry-1",
      listId: "list-1",
      kind: "printing",
      printingId: printingOnList.printingId,
      quantity: 1,
      ruleQuantity: 0,
      tradeOverride: EMPTY_TRADE_PREFERENCE,
      source: "manual",
      cardName: printingOnList.card.name,
      setId: printingOnList.setId,
      rarity: printingOnList.rarity,
      finish: printingOnList.finish,
      shortCode: printingOnList.shortCode,
      language: printingOnList.language,
      imageId: null,
    },
  ],
  owner: { displayName: "Some Member", gravatarHash: null },
};

const reservedCopyTradelist: PublicListDetailResponse = {
  list: {
    ...printingKindList.list,
    kind: "copy",
    name: "Poppy's tradelist",
  },
  entries: [
    {
      id: "entry-1",
      listId: "list-1",
      kind: "copy",
      copyId: "copy-1",
      printingId: printingOnList.printingId,
      quantity: 1,
      ruleQuantity: 0,
      tradeOverride: EMPTY_TRADE_PREFERENCE,
      source: "manual",
      cardName: printingOnList.card.name,
      setId: printingOnList.setId,
      rarity: printingOnList.rarity,
      finish: printingOnList.finish,
      shortCode: printingOnList.shortCode,
      language: printingOnList.language,
      imageId: null,
      reserved: true,
      onLoan: false,
    },
  ],
  owner: { displayName: "Poppy", gravatarHash: null },
};

const REQUEST_EXCHANGE = {
  mode: "request",
  groupSlug: "summoner-skirmish",
  groupName: "Summoner Skirmish",
  counterpartyUserId: "user-poppy",
  counterpartyName: "Poppy",
} as const;

describe("SharedListContent", () => {
  afterEach(() => {
    userTrades = undefined;
    setTradeQuantity.mutateAsync.mockReset();
    resetSelectionStore();
    document.body.innerHTML = "";
  });

  it("feeds the detail pane every catalog printing of a card on a printing-kind list", () => {
    render(
      <FilterSearchProvider value={{}}>
        <SharedListContent data={printingKindList} />
      </FilterSearchProvider>,
    );

    expect(screen.getByText("Detail pane printings: 2")).toBeInTheDocument();
  });

  it("marks a reserved copy with the shared trade chip in both the grid and the table", () => {
    render(
      <FilterSearchProvider value={{}}>
        <SharedListContent data={reservedCopyTradelist} exchange={REQUEST_EXCHANGE} />
      </FilterSearchProvider>,
    );

    const chips = screen.getAllByLabelText("Reserved");
    expect(chips).toHaveLength(2);
    for (const chip of chips) {
      expect(chip).toHaveTextContent(/^Reserved$/u);
    }
  });

  it("keeps the counterparty out of a shared list's trade markers", () => {
    render(
      <FilterSearchProvider value={{}}>
        <SharedListContent data={reservedCopyTradelist} exchange={REQUEST_EXCHANGE} />
      </FilterSearchProvider>,
    );

    expect(screen.queryByText(/Poppy/u)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request/iu })).not.toBeInTheDocument();
  });

  it("sends one request per click while the previous one is still settling", () => {
    const copy = reservedCopyTradelist.entries[0]!;
    const twoCopies: PublicListDetailResponse = {
      ...reservedCopyTradelist,
      entries: [
        { ...copy, id: "entry-1", copyId: "copy-1", reserved: false },
        { ...copy, id: "entry-2", copyId: "copy-2", reserved: false },
      ] as PublicListDetailResponse["entries"],
    };
    userTrades = {
      items: [
        {
          id: "trade-1",
          groupSlug: REQUEST_EXCHANGE.groupSlug,
          counterparty: { userId: REQUEST_EXCHANGE.counterpartyUserId },
          role: "receiver",
          status: "pending",
          printingId: printingOnList.printingId,
          quantity: 1,
        },
      ],
    };
    setTradeQuantity.mutateAsync.mockReturnValue(new Promise(() => {}));
    render(
      <FilterSearchProvider value={{}}>
        <SharedListContent data={twoCopies} exchange={REQUEST_EXCHANGE} />
      </FilterSearchProvider>,
    );

    const [request] = screen.getAllByRole("button", { name: /^Request$/u });
    fireEvent.click(request!);
    fireEvent.click(request!);

    expect(setTradeQuantity.mutateAsync).toHaveBeenCalledTimes(1);
    expect(setTradeQuantity.mutateAsync).toHaveBeenCalledWith({
      tradeId: "trade-1",
      quantity: 2,
      groupSlug: REQUEST_EXCHANGE.groupSlug,
    });
  });
});

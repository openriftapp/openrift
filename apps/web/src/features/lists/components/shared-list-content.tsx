import { legendDisplayName } from "@openrift/shared/card-name";
import { sideKey } from "@openrift/shared/printing-side";
import { COPY_KEYS } from "@openrift/shared/search-query/keys";
import type {
  ListEntryDetailResponse,
  ListKind,
  PublicListDetailResponse,
} from "@openrift/shared/types/api/list";
import type { Printing } from "@openrift/shared/types/catalog";
import { useRouter } from "@tanstack/react-router";
import { HandshakeIcon, HeartIcon, ListIcon, XIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { PAGE_TOP_BAR_STICKY, PageTopBarHeightContext } from "@/components/layout/page-top-bar";
import { Button } from "@/components/ui/button";
import { CountPillButton } from "@/components/ui/count-pill";
import {
  BrowserToolbar,
  CardBrowserFilterProvider,
} from "@/features/cards/components/card-browser-filter-scaffold";
import { CardCell } from "@/features/cards/components/card-cell";
import { CardCountStrip } from "@/features/cards/components/card-count-strip";
import { OwnedCollectionsPopover } from "@/features/cards/components/card-detail/owned-collections-popover";
import { CardStrip } from "@/features/cards/components/card-strip";
import { CardViewer } from "@/features/cards/components/card-viewer";
import { SelectionDetailOverlays } from "@/features/cards/components/selection-detail-overlays";
import { SelectionDetailPane } from "@/features/cards/components/selection-detail-pane";
import { StaticCountTableActions } from "@/features/cards/components/static-count-table-actions";
import { WishlistHeart } from "@/features/cards/components/wishlist-heart";
import { useCardData } from "@/features/cards/hooks/use-card-data";
import { useFilterActions, useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { useCardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCards } from "@/features/cards/hooks/use-cards";
import { FilterSearchProvider, useFilterSearch } from "@/features/cards/hooks/use-filter-search";
import { useSearchAndCloseDetail } from "@/features/cards/hooks/use-search-and-close-detail";
import { ADD_STRIP_HEIGHT } from "@/features/cards/lib/card-grid-constants";
import { cardPageHref } from "@/features/cards/lib/card-page-href";
import { selectionFindBy } from "@/features/cards/lib/card-tiles";
import { filterPrintingsByLanguages } from "@/features/cards/lib/filter-printings-by-languages";
import {
  CardRowActionsStoreContext,
  useOwnCardRowActionsStore,
} from "@/features/cards/stores/card-row-actions-store";
import { useCopies } from "@/features/collections/hooks/use-copies";
import {
  useOwnedCount,
  useOwnedCountsForPrintings,
} from "@/features/collections/hooks/use-owned-count";
import { maxOwnedCount } from "@/features/collections/lib/owned-bucket";
import { TradeProposalDialog } from "@/features/groups/components/trade-proposal-dialog";
import type {
  TradePrintingChoice,
  TradeProposalContext,
} from "@/features/groups/components/trade-proposal-dialog";
import { SharedTradeStatusChip } from "@/features/groups/components/trade-status-chip";
import {
  useCancelTrade,
  useSetTradeQuantity,
  useUserTrades,
} from "@/features/groups/hooks/use-card-trades";
import { useWishEntries } from "@/features/groups/hooks/use-wish-entries";
import { tradePrinting } from "@/features/groups/lib/trade-printing";
import {
  offerablePrintings,
  pendingRequestsByPrinting,
  personalCopyIdsByPrinting,
} from "@/features/groups/lib/tradelist-exchange";
import type { PendingRequest } from "@/features/groups/lib/tradelist-exchange";
import { LIST_KIND_ICON } from "@/features/lists/components/create-list-dialog";
import { ListHeader } from "@/features/lists/components/list-header";
import {
  collectListPrintings,
  kindToView,
  listTileCounts,
} from "@/features/lists/lib/list-entries";
import { useDisplayLanguages } from "@/hooks/use-display-languages";
import { useChannelRegistry } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useMeasuredHeight } from "@/hooks/use-measured-height";
import { useSession } from "@/hooks/use-session";
import type { CardRenderContext, CardViewerItem } from "@/lib/card-viewer-types";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn, PAGE_PADDING_NO_TOP } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";
import { useSelectionStore } from "@/stores/selection-store";

interface PendingTradeAction {
  printingId: string;
  action: "request" | "release";
}

function SharedListQuantityCell({
  itemId,
  entryByItemId,
}: {
  printing?: Printing;
  itemId?: string;
  entryByItemId: Map<string, ListEntryDetailResponse>;
}) {
  if (!itemId) {
    return null;
  }
  return <StaticCountTableActions count={entryByItemId.get(itemId)?.quantity ?? 0} />;
}

const EMPTY_PENDING_REQUESTS: ReadonlyMap<string, PendingRequest> = new Map();

const SHARED_HIDDEN_FILTER_SECTIONS: ReadonlySet<string> = new Set(["customTags"]);

/** A "Want" request on a member's tradelist, or an "Offer" on a member's wishlist. */
export type ListExchangeContext =
  | ({ mode: "request" } & TradeProposalContext)
  | ({ mode: "offer" } & TradeProposalContext);

interface SharedListContentProps {
  data: PublicListDetailResponse;
  backLink?: React.ReactNode;
  notice?: React.ReactNode;
  exchange?: ListExchangeContext;
}

/**
 * Public list browser: header + virtualised card grid. Shared between the
 * per-list public share route, the user-bundle nested list route, and the
 * friend-group shared-list route.
 */
export function SharedListContent({ data, backLink, exchange, notice }: SharedListContentProps) {
  const [topBarSlot, setTopBarSlot] = useState<HTMLDivElement | null>(null);
  const topBarHeight = useMeasuredHeight(topBarSlot);
  const { list, owner, entries } = data;

  return (
    <PageTopBarHeightContext value={topBarHeight}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div ref={setTopBarSlot} className={PAGE_TOP_BAR_STICKY}>
          <ListHeader
            list={list}
            entries={entries}
            attribution={{ kind: "owner", ownerName: owner.displayName }}
            backLink={backLink}
          />
        </div>
        <div className={cn(PAGE_PADDING_NO_TOP, "flex min-w-0 flex-1 flex-col")}>
          {notice}
          <SharedListBody data={data} exchange={exchange} />
        </div>
      </div>
    </PageTopBarHeightContext>
  );
}

function SharedListBody({
  data,
  exchange,
}: {
  data: PublicListDetailResponse;
  exchange?: ListExchangeContext;
}) {
  const hydrated = useHydrated();
  // Top bar renders before hydration so crawlers see the name + owner; the grid
  // needs client-only catalog and filter state, so it's deferred.
  if (!hydrated) {
    return null;
  }
  return (
    <Suspense
      fallback={<p className="text-muted-foreground py-3">{m.lists_share_loading_cards()}</p>}
    >
      <SharedListGrid data={data} exchange={exchange} />
    </Suspense>
  );
}

function SharedListGrid({
  data,
  exchange,
}: {
  data: PublicListDetailResponse;
  exchange?: ListExchangeContext;
}) {
  const rowActions = useOwnCardRowActionsStore();
  const { entries, list } = data;
  const { allPrintings, sidesByPrinting, printingsById, printingsByCardId, sets } = useCards();
  const display = useCardThumbnailDisplay();
  const showImages = useDisplayStore((state) => state.showImages);
  const channels = useChannelRegistry();
  const isMobile = useIsMobile();
  const router = useRouter();
  const [requestPrinting, setRequestPrinting] = useState<Printing | null>(null);
  const [offerTarget, setOfferTarget] = useState<{
    choices: TradePrintingChoice[];
    wantQuantity: number;
  } | null>(null);

  // Renders only when SharedListBody has gated this client-only; the query is SSR-unsafe otherwise.
  const { data: ownedCopies } = useCopies();
  const copyIdsByPrinting =
    exchange?.mode === "offer"
      ? personalCopyIdsByPrinting(ownedCopies)
      : new Map<string, string[]>();
  const offerChoicesForPrinting = (printing: Printing): TradePrintingChoice[] => {
    const candidatePrintingIds =
      list.kind === "printing"
        ? [printing.printingId]
        : (printingsByCardId.get(printing.cardId) ?? []).map((candidate) => candidate.printingId);
    return offerablePrintings(candidatePrintingIds, copyIdsByPrinting).map((entry) => ({
      printing:
        tradePrinting(
          { cardId: printing.cardId, printingId: entry.printingId },
          printingsByCardId,
          printingsById,
        ) ?? printing,
      available: entry.copyIds.length,
      copyIds: entry.copyIds,
    }));
  };

  // Polled and invalidated on every claim/release, so the markers track live state.
  const { data: userTrades } = useUserTrades();
  const pendingByPrinting =
    exchange?.mode === "request" && userTrades
      ? pendingRequestsByPrinting(userTrades.items, exchange.groupSlug, exchange.counterpartyUserId)
      : EMPTY_PENDING_REQUESTS;

  // Only fetched in request mode; empty for logged-out visitors.
  const wish = useWishEntries(exchange?.mode === "request");

  // Claim/release resize the single live trade per printing; the backend's
  // unique-live-trade index forbids opening a second one.
  // Both writes send absolute quantities read from the polled trades, so every control waits
  // for the write and its refetch.
  const setTradeQuantity = useSetTradeQuantity();
  const cancelTrade = useCancelTrade();
  const [pendingTradeAction, setPendingTradeAction] = useState<PendingTradeAction | null>(null);
  const tradeMutating =
    pendingTradeAction !== null || setTradeQuantity.isPending || cancelTrade.isPending;

  const handleClaim = async (printing: Printing) => {
    if (exchange?.mode !== "request" || tradeMutating) {
      return;
    }
    const pending = pendingByPrinting.get(printing.printingId);
    if (pending === undefined) {
      setRequestPrinting(printing);
      return;
    }
    setPendingTradeAction({ printingId: printing.printingId, action: "request" });
    await runReportedMutation(() =>
      setTradeQuantity.mutateAsync({
        tradeId: pending.tradeId,
        quantity: pending.quantity + 1,
        groupSlug: exchange.groupSlug,
      }),
    );
    setPendingTradeAction(null);
  };

  const handleRelease = async (printing: Printing) => {
    if (exchange?.mode !== "request" || tradeMutating) {
      return;
    }
    const pending = pendingByPrinting.get(printing.printingId);
    if (pending === undefined) {
      return;
    }
    setPendingTradeAction({ printingId: printing.printingId, action: "release" });
    await runReportedMutation(() =>
      pending.quantity > 1
        ? setTradeQuantity.mutateAsync({
            tradeId: pending.tradeId,
            quantity: pending.quantity - 1,
            groupSlug: exchange.groupSlug,
          })
        : cancelTrade.mutateAsync({ tradeId: pending.tradeId, groupSlug: exchange.groupSlug }),
    );
    setPendingTradeAction(null);
  };

  const { filters, sortBy, sortDir, groupBy, hasActiveFilters } = useFilterValues();
  const { setSearch } = useFilterActions();
  const filterSearch = useFilterSearch();
  const view: "cards" | "printings" | "copies" = kindToView(list.kind);
  const dataView: "cards" | "printings" = view === "copies" ? "printings" : view;

  const { listPrintings, entriesBySideKey } = collectListPrintings(
    entries,
    printingsById,
    printingsByCardId,
    sidesByPrinting,
  );

  const { data: ownedCounts } = useOwnedCountsForPrintings(
    listPrintings.map((printing) => printing.printingId),
    exchange?.mode === "request",
  );

  const { data: session } = useSession();
  const isLoggedIn = Boolean(session?.user);
  const { data: ownedCountByPrinting } = useOwnedCount(isLoggedIn);
  const ownedFilterActive = filters.ownedFilter.length > 0;
  const copiesFilterActive = filters.ownedCountMin !== null || filters.ownedCountMax !== null;
  const tileCounts = listTileCounts(
    list.kind,
    listPrintings,
    entries,
    entriesBySideKey,
    allPrintings,
    ownedFilterActive ? ownedCountByPrinting : undefined,
  );
  const copiesCountMax = maxOwnedCount(listPrintings, tileCounts.quantity, "printing");

  // Empty language prefs means show all.
  const userLanguages = useDisplayLanguages();
  const userScopedPrintingsByCardId = filterPrintingsByLanguages(printingsByCardId, userLanguages);

  const {
    sortedCards,
    printingsByCardId: filteredPrintingsByCardId,
    priceRangeByCardId,
    availableFilters,
    availableLanguages,
    filterCounts,
    setDisplayLabel,
    totalUniqueCards,
    filteredCount,
    searchAlternatives,
  } = useCardData({
    allPrintings: listPrintings,
    sets,
    filters,
    sortBy,
    sortDir,
    view: dataView,
    groupBy,
    ownedCountByPrinting: tileCounts.owned,
    copiesCountByPrinting: copiesFilterActive ? tileCounts.quantity : undefined,
    countBucketBy: "printing",
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    favoriteMarketplace: display.favoriteMarketplace,
    prices: display.prices,
    channels,
  });

  const items: CardViewerItem[] = [];
  const entryByItemId = new Map<string, ListEntryDetailResponse>();
  // Marks individual copy tiles, not whole printings, so unrequested copies of a
  // multi-copy entry stay requestable. Reserved copies are skipped (already
  // marked "Reserved").
  const requestedItemIds = new Set<string>();
  if (view === "copies") {
    const seenPrintings = new Set<string>();
    for (const sortedPrinting of sortedCards) {
      if (seenPrintings.has(sortedPrinting.printingId)) {
        continue;
      }
      seenPrintings.add(sortedPrinting.printingId);
      let remainingRequested = pendingByPrinting.get(sortedPrinting.printingId)?.quantity ?? 0;
      for (const entry of entriesBySideKey.get(sideKey(sortedPrinting)) ?? []) {
        // Rule-derived copy entries have no entry id; fall back to copyId for the tile key.
        const itemId =
          entry.id ?? (entry.kind === "copy" ? entry.copyId : sortedPrinting.printingId);
        items.push({ id: itemId, printing: sortedPrinting });
        entryByItemId.set(itemId, entry);
        const reserved = entry.kind === "copy" && entry.reserved;
        if (remainingRequested > 0 && !reserved) {
          requestedItemIds.add(itemId);
          remainingRequested -= 1;
        }
      }
    }
  } else {
    for (const sortedPrinting of sortedCards) {
      items.push({ id: sideKey(sortedPrinting), printing: sortedPrinting });
      const first = entriesBySideKey.get(sideKey(sortedPrinting))?.[0];
      if (first) {
        entryByItemId.set(sideKey(sortedPrinting), first);
      }
    }
  }

  const findBy = selectionFindBy(view, groupBy);

  const handleCardClick = (printing: Printing) => {
    useSelectionStore.getState().selectCard(printing, items, findBy);
  };

  const handleSearchAndClose = useSearchAndCloseDetail(setSearch);

  const renderCard = (item: CardViewerItem, ctx: CardRenderContext) => {
    const cardId = item.printing.cardId;
    const siblings =
      view === "cards"
        ? (list.kind === "card" ? userScopedPrintingsByCardId : filteredPrintingsByCardId).get(
            cardId,
          )
        : undefined;
    const entry = entryByItemId.get(item.id);
    const reserved = entry?.kind === "copy" && entry.reserved;
    // Reserved copies are never in requestedItemIds, so these two never overlap.
    const alreadyRequested = exchange?.mode === "request" && requestedItemIds.has(item.id);
    let strip: React.ReactNode;
    if (exchange?.mode === "request") {
      const ownedCount = ownedCounts?.totals[item.printing.printingId] ?? 0;
      const ownedSlot =
        ownedCount > 0 ? (
          <OwnedCollectionsPopover
            printingId={item.printing.printingId}
            cardName={legendDisplayName(item.printing.card)}
            printing={item.printing}
            count={ownedCount}
            align="start"
            pairedSideName={item.printing.pairedSide?.cardName}
          />
        ) : undefined;
      const wishEntries = wish.entriesForCopy(item.printing);
      const wishSlot = wishEntries.length > 0 ? <WishlistHeart entries={wishEntries} /> : undefined;
      strip = (
        <RequestStrip
          state={reserved ? "reserved" : alreadyRequested ? "requested" : "claimable"}
          ownedSlot={ownedSlot}
          wishSlot={wishSlot}
          disabled={tradeMutating}
          onRequest={() => void handleClaim(item.printing)}
          onRelease={() => void handleRelease(item.printing)}
        />
      );
    } else if (exchange?.mode === "offer") {
      const choices = offerChoicesForPrinting(item.printing);
      strip = (
        <OfferStrip
          disabled={choices.length === 0}
          onClick={() => setOfferTarget({ choices, wantQuantity: entry?.quantity ?? 1 })}
        />
      );
    } else if (entry && list.kind !== "copy") {
      strip = <CardCountStrip count={entry.quantity} icon={ListIcon} />;
    } else {
      strip = undefined;
    }

    return (
      <CardCell
        printing={item.printing}
        ctx={ctx}
        display={display}
        showImages={showImages}
        view={dataView}
        onClick={handleCardClick}
        href={cardPageHref(router, item.printing)}
        siblings={siblings}
        priceRange={priceRangeByCardId?.get(cardId)}
        strip={strip}
      />
    );
  };

  const totalDisplay = view === "copies" ? items.length : totalUniqueCards;
  const filteredDisplay = view === "copies" ? items.length : filteredCount;

  const toolbar = (
    <BrowserToolbar
      totalCards={totalDisplay}
      filteredCount={filteredDisplay}
      mobileDoneLabel={
        hasActiveFilters
          ? view === "cards"
            ? m.lists_entry_show_cards({ count: filteredDisplay })
            : view === "copies"
              ? m.lists_entry_show_copies({ count: filteredDisplay })
              : m.lists_entry_show_printings({ count: filteredDisplay })
          : undefined
      }
      hideViewToggle
    />
  );

  const detailPanePrintingsByCardId = userScopedPrintingsByCardId;

  const rightPane = isMobile ? undefined : (
    <SelectionDetailPane
      items={items}
      printingsByCardId={detailPanePrintingsByCardId}
      showImages={showImages}
      onSearchAndClose={handleSearchAndClose}
    />
  );

  if (listPrintings.length === 0) {
    return (
      <EmptyState
        className="flex-1"
        icon={LIST_KIND_ICON[list.kind]}
        title={emptyTitleFor(list.kind)}
        description={m.lists_share_empty_description()}
      />
    );
  }

  // Without this override, filterSearch.view falls back to the URL/default
  // ("cards") on printing- and copy-kind lists.
  return (
    <CardRowActionsStoreContext value={rowActions}>
      <FilterSearchProvider value={{ ...filterSearch, view }}>
        <CardBrowserFilterProvider
          searchAlternatives={searchAlternatives}
          availableFilters={availableFilters}
          availableLanguages={availableLanguages}
          filterCounts={filterCounts}
          setDisplayLabel={setDisplayLabel}
          hiddenSections={SHARED_HIDDEN_FILTER_SECTIONS}
          ownedCountMax={copiesCountMax}
          ownedBucketsHidden={!isLoggedIn}
          unsupportedSearchKeys={COPY_KEYS}
        >
          <CardViewer
            items={items}
            totalItems={view === "copies" ? entries.length : listPrintings.length}
            renderCard={renderCard}
            toolbar={toolbar}
            rightPane={rightPane}
            addStripHeight={ADD_STRIP_HEIGHT}
            table={
              exchange?.mode === "request"
                ? {
                    actionsColumn: "narrow",
                    actionsLabel: m.lists_share_actions_trade(),
                    actionsCell: (
                      <TradelistRequestActionsCell
                        entryByItemId={entryByItemId}
                        requestedItemIds={requestedItemIds}
                        disabled={tradeMutating}
                        pendingAction={pendingTradeAction}
                        onRequest={(printing) => void handleClaim(printing)}
                        onRelease={(printing) => void handleRelease(printing)}
                      />
                    ),
                  }
                : exchange?.mode === "offer"
                  ? {
                      actionsColumn: "narrow",
                      actionsLabel: m.lists_share_actions_offer(),
                      actionsCell: (
                        <OfferActionsCell
                          entryByItemId={entryByItemId}
                          offerChoicesForPrinting={offerChoicesForPrinting}
                          onOffer={(choices, wantQuantity) =>
                            setOfferTarget({ choices, wantQuantity })
                          }
                        />
                      ),
                    }
                  : list.kind === "copy"
                    ? { actionsColumn: "none" }
                    : {
                        actionsColumn: "narrow",
                        actionsLabel: m.lists_share_actions_qty(),
                        actionsCell: <SharedListQuantityCell entryByItemId={entryByItemId} />,
                      }
            }
          >
            <SelectionDetailOverlays
              items={items}
              printingsByCardId={detailPanePrintingsByCardId}
              showImages={showImages}
              onSearchAndClose={handleSearchAndClose}
            />
          </CardViewer>
          {exchange?.mode === "request" ? (
            <TradeProposalDialog
              side="request"
              open={requestPrinting !== null}
              onOpenChange={(open) => {
                if (!open) {
                  setRequestPrinting(null);
                }
              }}
              choices={
                requestPrinting
                  ? [
                      {
                        printing: requestPrinting,
                        available: entriesBySideKey.get(sideKey(requestPrinting))?.length ?? 1,
                      },
                    ]
                  : []
              }
              groupSlug={exchange.groupSlug}
              groupName={exchange.groupName}
              counterpartyUserId={exchange.counterpartyUserId}
              counterpartyName={exchange.counterpartyName}
            />
          ) : null}
          {exchange?.mode === "offer" ? (
            <TradeProposalDialog
              side="offer"
              open={offerTarget !== null}
              onOpenChange={(open) => {
                if (!open) {
                  setOfferTarget(null);
                }
              }}
              choices={offerTarget?.choices ?? []}
              wantQuantity={offerTarget?.wantQuantity ?? 1}
              groupSlug={exchange.groupSlug}
              groupName={exchange.groupName}
              counterpartyUserId={exchange.counterpartyUserId}
              counterpartyName={exchange.counterpartyName}
            />
          ) : null}
        </CardBrowserFilterProvider>
      </FilterSearchProvider>
    </CardRowActionsStoreContext>
  );
}

function RequestStrip({
  state,
  ownedSlot,
  wishSlot,
  disabled,
  onRequest,
  onRelease,
}: {
  state: "claimable" | "requested" | "reserved";
  ownedSlot?: React.ReactNode;
  wishSlot?: React.ReactNode;
  disabled?: boolean;
  onRequest: () => void;
  onRelease: () => void;
}) {
  return (
    <CardStrip
      left={
        (ownedSlot || wishSlot) && (
          <>
            {ownedSlot}
            {wishSlot}
          </>
        )
      }
      right={
        // Share-token access has no session: the reserved chip must never name who the copy is promised to.
        state === "reserved" ? (
          <SharedTradeStatusChip />
        ) : state === "requested" ? (
          <CountPillButton
            variant="primary"
            tabIndex={-1}
            disabled={disabled}
            aria-label={m.lists_share_cancel_copy_aria()}
            title={m.lists_share_cancel_copy_title()}
            onClick={(event) => {
              event.stopPropagation();
              if (!disabled) {
                onRelease();
              }
            }}
          >
            <span>{m.lists_share_requested()}</span>
            <XIcon className="size-3" />
          </CountPillButton>
        ) : (
          <CountPillButton
            tabIndex={-1}
            disabled={disabled}
            aria-label={m.lists_share_request_copy_aria()}
            onClick={(event) => {
              event.stopPropagation();
              if (!disabled) {
                onRequest();
              }
            }}
          >
            <HeartIcon className="size-3" />
            <span>{m.lists_share_request()}</span>
          </CountPillButton>
        )
      }
    />
  );
}

function OfferStrip({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <CardStrip
      center={
        <CountPillButton
          tabIndex={-1}
          aria-label={disabled ? m.lists_share_not_owned() : m.lists_share_offer_aria()}
          title={disabled ? m.lists_share_not_owned() : undefined}
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            if (!disabled) {
              onClick();
            }
          }}
        >
          <HandshakeIcon className="size-3" />
          <span>{m.lists_share_offer()}</span>
        </CountPillButton>
      }
    />
  );
}

/** `printing` and `itemId` are injected by the table via cloneElement; absent on header/placeholder rows. */
function TradelistRequestActionsCell({
  printing,
  itemId,
  entryByItemId,
  requestedItemIds,
  disabled,
  pendingAction,
  onRequest,
  onRelease,
}: {
  printing?: Printing;
  itemId?: string;
  entryByItemId: Map<string, ListEntryDetailResponse>;
  requestedItemIds: ReadonlySet<string>;
  disabled?: boolean;
  pendingAction: PendingTradeAction | null;
  onRequest: (printing: Printing) => void;
  onRelease: (printing: Printing) => void;
}) {
  if (!printing) {
    return null;
  }
  const pendingOnRow = pendingAction?.printingId === printing.printingId;
  if (itemId && requestedItemIds.has(itemId)) {
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={disabled}
        pending={pendingOnRow && pendingAction.action === "release"}
        aria-label={m.lists_share_cancel_copy_aria()}
        onClick={() => onRelease(printing)}
      >
        {m.lists_share_requested()}
        <XIcon className="size-3" />
      </Button>
    );
  }
  const entry = itemId ? entryByItemId.get(itemId) : undefined;
  if (entry?.kind === "copy" && entry.reserved) {
    return <SharedTradeStatusChip />;
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      pending={pendingOnRow && pendingAction.action === "request"}
      onClick={() => onRequest(printing)}
    >
      {m.lists_share_request()}
    </Button>
  );
}

/** `printing` and `itemId` are injected by the table via cloneElement; absent on header/placeholder rows. */
function OfferActionsCell({
  printing,
  itemId,
  entryByItemId,
  offerChoicesForPrinting,
  onOffer,
}: {
  printing?: Printing;
  itemId?: string;
  entryByItemId: Map<string, ListEntryDetailResponse>;
  offerChoicesForPrinting: (printing: Printing) => TradePrintingChoice[];
  onOffer: (choices: TradePrintingChoice[], wantQuantity: number) => void;
}) {
  if (!printing) {
    return null;
  }
  const choices = offerChoicesForPrinting(printing);
  const wantQuantity = (itemId ? entryByItemId.get(itemId)?.quantity : undefined) ?? 1;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={choices.length === 0}
      title={choices.length === 0 ? m.lists_share_not_owned() : undefined}
      onClick={() => onOffer(choices, wantQuantity)}
    >
      {m.lists_share_offer()}
    </Button>
  );
}

function emptyTitleFor(kind: ListKind): string {
  if (kind === "copy") {
    return m.lists_entry_empty_copy_title();
  }
  if (kind === "printing") {
    return m.lists_entry_empty_printing_title();
  }
  return m.lists_entry_empty_card_title();
}

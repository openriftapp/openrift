import { enumLabel } from "@openrift/shared/enum-label";
import { EMPTY_PRICE_LOOKUP } from "@openrift/shared/price-lookup";
import { countPrintings, sideKey } from "@openrift/shared/printing-side";
import { searchUsesCopyKeys } from "@openrift/shared/search-query/evaluate";
import type { Printing } from "@openrift/shared/types/catalog";
import { getRouteApi } from "@tanstack/react-router";
import { PackageIcon } from "lucide-react";
import { useState } from "react";
import { useStore } from "zustand";

import { Toggle } from "@/components/ui/toggle";
import { BrowserCardCell } from "@/features/cards/components/browser-card-cell";
import { BrowserCardViewer } from "@/features/cards/components/browser-card-viewer";
import {
  BrowserToolbar,
  CardBrowserFilterProvider,
} from "@/features/cards/components/card-browser-filter-scaffold";
import { CardDetailActions } from "@/features/cards/components/card-detail/card-detail-actions";
import { FirstRowGrid } from "@/features/cards/components/first-row-grid";
import { SelectionDetailOverlays } from "@/features/cards/components/selection-detail-overlays";
import { SelectionDetailPane } from "@/features/cards/components/selection-detail-pane";
import { TableCountActions } from "@/features/cards/components/table-count-actions";
import { useCardData, useCatalogFilterMeta } from "@/features/cards/hooks/use-card-data";
import { useCardDeepLink } from "@/features/cards/hooks/use-card-deep-link";
import { useFilterActions, useFilterValues } from "@/features/cards/hooks/use-card-filters";
import { useCardThumbnailDisplayWith } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCatalogWhenReady } from "@/features/cards/hooks/use-cards";
import { useFilterCountsVisible } from "@/features/cards/hooks/use-filter-counts-visible";
import { useFilterSearchKey } from "@/features/cards/hooks/use-filter-search";
import { usePricesOnDemand } from "@/features/cards/hooks/use-prices";
import { useSearchAndCloseDetail } from "@/features/cards/hooks/use-search-and-close-detail";
import { ADD_STRIP_HEIGHT } from "@/features/cards/lib/card-grid-constants";
import { selectionFindBy, tileSiblings } from "@/features/cards/lib/card-tiles";
import { fromWireFacets, fromWireFilterCounts } from "@/features/cards/lib/cards-facets";
import type { UseCardsResult } from "@/features/cards/lib/catalog-queries";
import { filterPrintingsByLanguages } from "@/features/cards/lib/filter-printings-by-languages";
import { PairedSideContext, pairedSideLookup } from "@/features/cards/lib/paired-side-context";
import {
  CardRowActionsStoreContext,
  useOwnCardRowActionsStore,
} from "@/features/cards/stores/card-row-actions-store";
import { usePrintingLightboxStore } from "@/features/cards/stores/printing-lightbox-store";
import { useSiblingOverrideStore } from "@/features/cards/stores/sibling-override-store";
import { AnnotatedDisposeDialog } from "@/features/collections/components/annotated-dispose-dialog";
import { QuickAddPalette } from "@/features/collections/components/quick-add-palette";
import { VariantLocationsPopoverHost } from "@/features/collections/components/variant-locations-popover-host";
import { useCollectionsList } from "@/features/collections/hooks/use-collections";
import { useOwnedCopySearch } from "@/features/collections/hooks/use-owned-copy-search";
import { useOwnedCount } from "@/features/collections/hooks/use-owned-count";
import { useQuickAddActions } from "@/features/collections/hooks/use-quick-add-actions";
import { useRowActionHandlers } from "@/features/collections/hooks/use-row-action-handlers";
import { maxOwnedCount } from "@/features/collections/lib/owned-bucket";
import { useAddModeStore } from "@/features/collections/stores/add-mode-store";
import type { VariantPopoverIntent } from "@/features/collections/stores/add-mode-store";
import { useWishEntries } from "@/features/groups/hooks/use-wish-entries";
import { WishlistPickerHost } from "@/features/lists/components/wishlist-picker-host";
import { useRegisterQuickAdd } from "@/hooks/use-command-palette";
import { useChannelRegistry } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useSeedLanguagesFromPrefs } from "@/hooks/use-seed-languages-from-prefs";
import { useSession } from "@/hooks/use-session";
import type { CardRenderContext, CardViewerItem } from "@/lib/card-viewer-types";
import { useConstant } from "@/lib/use-constant";
import { m } from "@/paraglide/messages.js";
import { useCommandPaletteStore } from "@/stores/command-palette-store";
import { useDisplayStore } from "@/stores/display-store";
import { useSelectionStore } from "@/stores/selection-store";

const cardsRouteApi = getRouteApi("/_app/cards");

const EMPTY_CATALOG: UseCardsResult = {
  allPrintings: [],
  cardsById: {},
  printingsById: {},
  printingsBySideKey: {},
  sidesByPrinting: new Map(),
  printingsByCardId: new Map(),
  sets: [],
};

const CARD_BROWSER_HIDDEN_LOGGED_IN: ReadonlySet<string> = new Set(["customTags"]);
const CARD_BROWSER_HIDDEN_LOGGED_OUT: ReadonlySet<string> = new Set(["owned", "customTags"]);

interface CatalogActionsCellProps {
  printing?: Printing;
  view: "cards" | "printings";
  printingsByCardId: Map<string, Printing[]>;
}

function CatalogActionsCell({ printing, view, printingsByCardId }: CatalogActionsCellProps) {
  if (!printing) {
    return null;
  }
  return (
    <TableCountActions
      printing={printing}
      siblingIds={
        view === "cards"
          ? printingsByCardId.get(printing.cardId)?.map((sibling) => sibling.printingId)
          : undefined
      }
    />
  );
}

/** Never suspends: it renders on the server, so the toolbar keeps its input through hydration. */
export function CardBrowser() {
  const rowActions = useOwnCardRowActionsStore<"catalog">();
  const { dispatchIncrement, dispatchDecrement } = useStore(rowActions, (state) => state.dispatch);
  const hydrated = useHydrated();
  const loaderData = cardsRouteApi.useLoaderData();
  const urlSearch = cardsRouteApi.useSearch();
  const catalog = useCatalogWhenReady(hydrated);
  const loadedPrices = usePricesOnDemand(hydrated);
  const live = hydrated && catalog !== undefined && loadedPrices !== undefined;
  const isMobile = useIsMobile();
  const showImages = useDisplayStore((s) => s.showImages);
  const cardsShowCounts = useDisplayStore((s) => s.cardsShowCounts);
  const toggleCardsShowCounts = useDisplayStore((s) => s.toggleCardsShowCounts);
  const {
    allPrintings,
    printingsById,
    printingsBySideKey,
    sets,
    printingsByCardId: catalogAllPrintingsByCardId,
  } = live ? catalog : EMPTY_CATALOG;
  const channels = useChannelRegistry();
  const display = useCardThumbnailDisplayWith(loadedPrices ?? EMPTY_PRICE_LOOKUP);
  const { data: session } = useSession();
  const isLoggedIn = Boolean(session?.user);
  // Gated on `live` so the copies sync and wishlist fetches start after the catalogue download.
  const { data: ownedCountByPrinting } = useOwnedCount(isLoggedIn && live);
  // One membership feed for the whole grid: per-cell subscriptions would
  // refetch every wishlist's detail once per visible cell.
  const wish = useWishEntries(isLoggedIn && live);
  const [wishTarget, setWishTarget] = useState<Printing | null>(null);

  const collections = useCollectionsList();
  const inbox = collections?.find((collection) => collection.isInbox);
  const inboxId = inbox?.id;
  // No viewCollectionId: the catalog isn't scoped to one collection, so `-`
  // looks across all of them and escalates to the popover on ambiguity.
  const {
    handleQuickAdd,
    handleAddToCollection,
    tryUndoAdd,
    handleOpenVariants,
    handleDisposeFromCollection,
    closeVariants,
    pendingAnnotatedDispose,
    confirmAnnotatedDispose,
    cancelAnnotatedDispose,
    disposeIsPending,
  } = useQuickAddActions(inboxId);
  const quickAddOpen = useCommandPaletteStore((state) => state.quickAddOpen);
  const setQuickAddOpen = useCommandPaletteStore((state) => state.setQuickAddOpen);
  // claimsShortcut: false — Ctrl+K stays the global palette here since this
  // page is already a card search; quick add is its first row instead.
  useRegisterQuickAdd({
    key: inboxId ? `catalog:${inboxId}` : null,
    label: m.cards_quick_add_to_inbox(),
    claimsShortcut: false,
  });

  const {
    filters,
    sortBy,
    sortDir,
    view: rawView,
    groupBy,
    groupDir,
    hasActiveFilters,
  } = useFilterValues();
  const { setSearch } = useFilterActions();

  const view = rawView === "copies" ? "printings" : rawView;

  useSeedLanguagesFromPrefs(urlSearch.languages);

  // The loader ran for the server-rendered search and does not rerun when the search changes.
  const searchKey = useFilterSearchKey();
  const loaderSearchKey = useConstant(() => searchKey);
  const countsPending = !live && searchKey !== loaderSearchKey;

  // No useDeferredValue on the filter state: deferring split each toggle into
  // two commits and measured slower on a throttled phone than one commit does.
  const ownedFilterActive =
    filters.ownedFilter.length > 0 ||
    filters.ownedCountMin !== null ||
    filters.ownedCountMax !== null;
  // undefined (not the live map) when inactive, so useCardData's return ref
  // stays stable across +/- clicks and sortedCards → items → groups don't churn.
  const ownedCountForCardData = ownedFilterActive ? ownedCountByPrinting : undefined;
  const copySearch = useOwnedCopySearch(isLoggedIn && live && searchUsesCopyKeys(filters.search));

  const {
    sortedCards,
    printingsByCardId,
    priceRangeByCardId,
    totalUniqueCards,
    filteredCount,
    searchAlternatives,
  } = useCardData({
    allPrintings,
    sets,
    filters,
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    sortBy,
    sortDir,
    view,
    groupBy,
    ownedCountByPrinting: ownedCountForCardData,
    favoriteMarketplace: display.favoriteMarketplace,
    prices: display.prices,
    // Meta comes from the useCatalogFilterMeta call below; enabling it here
    // too would run computeFilterCounts twice per filter change.
    metaEnabled: false,
    channels,
    copySearch,
  });

  // Scoped only by the language filter, not the grid's other content filters,
  // so the detail-pane picker still lists every printing of the clicked card.
  const detailPanePrintingsByCardId = filterPrintingsByLanguages(
    catalogAllPrintingsByCardId,
    filters.languages,
  );

  const hiddenFilterSections = isLoggedIn
    ? CARD_BROWSER_HIDDEN_LOGGED_IN
    : CARD_BROWSER_HIDDEN_LOGGED_OUT;

  // Computed from the always-on owned map, not the gated one above, since it
  // feeds only the filter chrome and can't reintroduce grid churn on +/- clicks.
  const ownedCountBound = maxOwnedCount(
    allPrintings,
    ownedCountByPrinting ?? {},
    view === "printings" ? "printing" : "card",
  );

  const ownedCountForMeta = ownedFilterActive ? ownedCountByPrinting : undefined;
  // Skip the counts pass, the most expensive part of a filter change, while
  // the options drawer (the only place phones show counts) is closed.
  const countsVisible = useFilterCountsVisible();
  const filterMeta = useCatalogFilterMeta({
    allPrintings,
    sets,
    filters,
    ownedFilter: filters.ownedFilter,
    ownedCountMin: filters.ownedCountMin,
    ownedCountMax: filters.ownedCountMax,
    view,
    ownedCountByPrinting: ownedCountForMeta,
    favoriteMarketplace: display.favoriteMarketplace,
    prices: display.prices,
    countsEnabled: countsVisible,
    channels,
    copySearch,
  });

  const items: CardViewerItem[] = sortedCards.map((printing) => ({
    id: sideKey(printing),
    printing,
  }));

  const inCardsView = view === "cards";
  const findBy = selectionFindBy(view, groupBy);

  useCardDeepLink({ linkedPrintingId: urlSearch.printingId, printingsById, items });

  const loaderFilters =
    live || loaderData.facets === null ? null : fromWireFacets(loaderData.facets);
  // The catalogue's first chunk holds only the shown languages; the loader's list keeps
  // the language chip from disappearing until the rest arrives.
  const knownLanguages = [
    ...new Set([...loaderData.availableLanguages, ...filterMeta.availableLanguages]),
  ];
  const shownMeta =
    loaderFilters === null
      ? { ...filterMeta, availableLanguages: knownLanguages }
      : {
          availableFilters: loaderFilters,
          availableLanguages: loaderData.availableLanguages,
          filterCounts:
            countsPending || loaderData.filterCounts === null
              ? undefined
              : fromWireFilterCounts(loaderData.filterCounts),
          setDisplayLabel: (slug: string) => enumLabel(loaderData.setLabels, slug),
        };
  const shownTotal = live ? totalUniqueCards : loaderData.counts.totalCards;
  const shownFiltered = live ? filteredCount : loaderData.counts.filteredCount;

  const handleGridCardClick = (printing: Printing) => {
    useSelectionStore.getState().selectCard(printing, items, findBy);
  };

  const handleSiblingClick = (printing: Printing) => {
    usePrintingLightboxStore.getState().request(sideKey(printing));
    handleGridCardClick(printing);
    useSiblingOverrideStore.getState().setOverride("cards", printing.cardId, sideKey(printing));
  };

  // Hiding counts only affects the tile display: the right-click menu and
  // the grid's +/- keys keep recording copies while counts are hidden.
  const showStrip = isLoggedIn && cardsShowCounts;
  const hasAddTarget = handleQuickAdd !== undefined;
  const canAdd = showStrip && hasAddTarget;

  const openVariantsForTile = handleOpenVariants
    ? (printing: Printing, anchorEl: HTMLElement, intent: VariantPopoverIntent) =>
        handleOpenVariants(printing, anchorEl, intent, groupBy === "set", !inCardsView)
    : undefined;

  /**
   * Owned variants are counted on click, not pre-bucketed into a map, since
   * that map would rebuild on every +/- and bust the grid's memoization.
   */
  const handleDecrement = (printing: Printing, anchorEl?: HTMLElement) => {
    if (useAddModeStore.getState().closeVariantsOn(anchorEl)) {
      return;
    }
    const tile = inCardsView
      ? tileSiblings(printing, printingsByCardId.get(printing.cardId), groupBy)
      : undefined;
    const ownedVariantCount = countPrintings(
      tile?.filter((sibling) => (ownedCountByPrinting?.[sibling.printingId] ?? 0) > 0) ?? [],
    );
    if (ownedVariantCount > 1 && openVariantsForTile && anchorEl) {
      openVariantsForTile(printing, anchorEl, "remove");
      return;
    }
    void (async () => {
      const result = await tryUndoAdd?.(printing);
      if (result === "ambiguous" && openVariantsForTile && anchorEl) {
        openVariantsForTile(printing, anchorEl, "remove");
      }
    })();
  };

  useRowActionHandlers(rowActions, {
    onRowClick: handleGridCardClick,
    onSiblingClick: handleSiblingClick,
    onIncrement:
      handleQuickAdd &&
      ((printing, modifiers, quantity) => void handleQuickAdd(printing, modifiers, quantity)),
    onDecrement: hasAddTarget ? handleDecrement : undefined,
    onOpenVariants: openVariantsForTile,
    onAddToWishlist: isLoggedIn ? setWishTarget : undefined,
  });

  const searchAndClose = useSearchAndCloseDetail(setSearch);

  const renderCard = (item: CardViewerItem, ctx: CardRenderContext) => {
    const cardId = item.printing.cardId;
    const allCardSiblings = printingsByCardId.get(cardId);
    const siblings = inCardsView
      ? tileSiblings(item.printing, allCardSiblings, groupBy)
      : allCardSiblings;

    // Looked up against the tile's representative printing, not the cell's
    // overridden one, so the heart stays steady while variants are cycled.
    const cardWishEntries = isLoggedIn
      ? wish.entriesForPrinting(cardId, item.printing.printingId)
      : undefined;

    return (
      <BrowserCardCell
        printing={item.printing}
        itemId={item.id}
        siblings={inCardsView ? siblings : undefined}
        cardWidth={ctx.cardWidth}
        priority={ctx.priority}
        showImages={showImages}
        view={view}
        display={display}
        priceRange={priceRangeByCardId?.get(cardId)}
        showStrip={showStrip}
        canAdd={canAdd}
        canWish={isLoggedIn}
        addTargetName={inbox?.name}
        wishEntries={cardWishEntries?.length ? cardWishEntries : undefined}
        inCardsView={inCardsView}
      />
    );
  };

  const showCountsButton = isLoggedIn ? (
    <Toggle
      variant="control"
      pressed={cardsShowCounts}
      onPressedChange={toggleCardsShowCounts}
      title={cardsShowCounts ? m.cards_grid_hide_owned_count() : m.cards_grid_show_owned_count()}
      aria-label={
        cardsShowCounts ? m.cards_grid_hide_owned_count() : m.cards_grid_show_owned_count()
      }
    >
      <PackageIcon className="size-4" />
      <span>{m.cards_grid_owned_count_label()}</span>
    </Toggle>
  ) : null;

  const toolbar = (
    <BrowserToolbar
      totalCards={shownTotal}
      filteredCount={shownFiltered}
      countsPending={countsPending}
      mobileDoneLabel={
        hasActiveFilters && !countsPending
          ? view === "cards"
            ? m.cards_grid_show_n_cards({ count: shownFiltered })
            : m.cards_grid_show_n_printings({ count: shownFiltered })
          : undefined
      }
      extras={showCountsButton}
    />
  );

  const detailActions = isLoggedIn
    ? (printing: Printing) => (
        <CardDetailActions
          printing={printing}
          siblings={detailPanePrintingsByCardId.get(printing.cardId)}
          incrementDisabled={!hasAddTarget}
          wishEntries={wish.entriesForPrinting(printing.cardId, printing.printingId)}
          onAddToWishlist={setWishTarget}
          onIncrement={dispatchIncrement}
          onDecrement={dispatchDecrement}
        />
      )
    : undefined;

  const rightPane = isMobile ? undefined : (
    <SelectionDetailPane
      items={items}
      printingsByCardId={detailPanePrintingsByCardId}
      showImages={showImages}
      onSearchAndClose={searchAndClose}
      actions={detailActions}
    />
  );

  return (
    <CardRowActionsStoreContext value={rowActions}>
      <CardBrowserFilterProvider
        searchAlternatives={searchAlternatives}
        availableFilters={shownMeta.availableFilters}
        availableLanguages={shownMeta.availableLanguages}
        filterCounts={shownMeta.filterCounts}
        setDisplayLabel={shownMeta.setDisplayLabel}
        hiddenSections={hiddenFilterSections}
        ownedCountMax={live ? ownedCountBound : undefined}
      >
        <PairedSideContext value={pairedSideLookup(printingsBySideKey)}>
          <BrowserCardViewer
            items={items}
            totalItems={allPrintings.length}
            renderCard={renderCard}
            setOrder={sets}
            groupBy={groupBy}
            groupDir={groupDir}
            renderedCards={sortedCards}
            printingsByCardId={printingsByCardId}
            view={view}
            toolbar={toolbar}
            rightPane={rightPane}
            stale={countsPending}
            pendingGrid={live ? undefined : <FirstRowGrid />}
            addStripHeight={showStrip ? ADD_STRIP_HEIGHT : undefined}
            table={{
              actionsColumn: showStrip ? (canAdd ? "stepper" : "narrow") : "none",
              actionsCell: showStrip ? (
                <CatalogActionsCell view={view} printingsByCardId={printingsByCardId} />
              ) : undefined,
            }}
          >
            <SelectionDetailOverlays
              items={items}
              printingsByCardId={detailPanePrintingsByCardId}
              showImages={showImages}
              onSearchAndClose={searchAndClose}
              actions={detailActions}
            />
          </BrowserCardViewer>
        </PairedSideContext>

        {/* Variant×collection popover. Self-subscribes to the add-mode store so
          opening it never re-renders this grid. */}
        {live && (
          <VariantLocationsPopoverHost
            catalogPrintingsByCardId={printingsByCardId}
            languageScopedPrintingsByCardId={detailPanePrintingsByCardId}
            onQuickAdd={handleQuickAdd && ((printing) => void handleQuickAdd(printing))}
            defaultTargetCollectionId={inboxId}
            onAddToCollection={(printing, collectionId) =>
              void handleAddToCollection(printing, collectionId)
            }
            onRemoveFromCollection={(printing, collectionId) =>
              void handleDisposeFromCollection(printing, collectionId)
            }
            closeVariants={closeVariants}
          />
        )}
      </CardBrowserFilterProvider>
      {live && <WishlistPickerHost target={wishTarget} onClose={() => setWishTarget(null)} />}
      {live && (
        <AnnotatedDisposeDialog
          pending={pendingAnnotatedDispose}
          onConfirm={() => void confirmAnnotatedDispose()}
          onCancel={cancelAnnotatedDispose}
          isPending={disposeIsPending}
        />
      )}
      {live && inbox && (
        <QuickAddPalette
          open={quickAddOpen}
          onOpenChange={setQuickAddOpen}
          collectionId={inbox.id}
          collectionName={inbox.name}
          printingsByCardId={catalogAllPrintingsByCardId}
          ownedCountByPrinting={ownedCountByPrinting}
          collections={collections}
        />
      )}
    </CardRowActionsStoreContext>
  );
}

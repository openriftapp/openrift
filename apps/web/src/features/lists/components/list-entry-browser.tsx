import { countPrintings } from "@openrift/shared/printing-side";
import type {
  CardTradeLiveAnnotation,
  CardTradeResponse,
} from "@openrift/shared/types/api/card-trade";
import type { ListEntryDetailResponse, ListKind } from "@openrift/shared/types/api/list";
import type { StoreOnLists } from "@openrift/shared/types/api/store-cards";
import type { Currency, TradePreference } from "@openrift/shared/types/api/trade-preferences";
import type { Printing } from "@openrift/shared/types/catalog";
import type { ListRule, ListRuleCombine } from "@openrift/shared/types/list-rule";
import { BookOpenIcon, CopyIcon, LibraryBigIcon, ListIcon, Trash2Icon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { FloatingActionBar } from "@/components/floating-action-bar";
import { Toggle } from "@/components/ui/toggle";
import {
  BrowserToolbar,
  CardBrowserFilterProvider,
} from "@/features/cards/components/card-browser-filter-scaffold";
import { CardViewer } from "@/features/cards/components/card-viewer";
import { SelectModeActions } from "@/features/cards/components/select-mode-actions";
import { SelectionDetailOverlays } from "@/features/cards/components/selection-detail-overlays";
import { SelectionDetailPane } from "@/features/cards/components/selection-detail-pane";
import { useFilterActions } from "@/features/cards/hooks/use-card-filters";
import { useCards } from "@/features/cards/hooks/use-cards";
import { FilterSearchProvider, useFilterSearch } from "@/features/cards/hooks/use-filter-search";
import { ADD_STRIP_HEIGHT } from "@/features/cards/lib/card-grid-constants";
import {
  CardRowActionsStoreContext,
  useOwnCardRowActionsStore,
} from "@/features/cards/stores/card-row-actions-store";
import { useSiblingOverrideStore } from "@/features/cards/stores/sibling-override-store";
import { TradePreferenceDialog } from "@/features/groups/components/trade-preference-dialog";
import { useLiveTradesByPrinting, useUserTrades } from "@/features/groups/hooks/use-card-trades";
import { AddEntryToCollectionDialog } from "@/features/lists/components/add-entry-to-collection-dialog";
import { ListActionsCell } from "@/features/lists/components/list-actions-cell";
import { ListGridCell } from "@/features/lists/components/list-grid-cell";
import { ListIntroBanner } from "@/features/lists/components/list-intro-banner";
import { ListRemoveDialog } from "@/features/lists/components/list-remove-dialog";
import { MoveCopiesToCollectionDialog } from "@/features/lists/components/move-copies-to-collection-dialog";
import { MoveToListDialog } from "@/features/lists/components/move-to-list-dialog";
import { RuleKeepSection } from "@/features/lists/components/rule-keep-section";
import { TakeOffTradelistDialog } from "@/features/lists/components/take-off-tradelist-dialog";
import { useListEntryBrowserData } from "@/features/lists/hooks/use-list-entry-browser-data";
import { useListEntryBrowserSelection } from "@/features/lists/hooks/use-list-entry-browser-selection";
import { selectedCopyIds, visibleCopyIds } from "@/features/lists/lib/list-entries";
import { entryAddsCopies } from "@/features/lists/lib/list-move";
import { buildListTradeIndex } from "@/features/lists/lib/list-trade-status";
import { useStoresOnLists } from "@/features/stores/hooks/use-store-card-lists";
import { buildStoreListIndex } from "@/features/stores/lib/stores-on-lists";
import { useIsMobile } from "@/hooks/use-is-mobile";
import type { CardRenderContext, CardViewerItem } from "@/lib/card-viewer-types";
import { m } from "@/paraglide/messages.js";
import { useOnboardingStore } from "@/stores/onboarding-store";

const LIST_HIDDEN_FILTER_SECTIONS: ReadonlySet<string> = new Set(["customTags"]);

// Stable reference: a fresh array here would rebuild the trade index every
// render and break the grid cells' memo.
const NO_TRADE_ANNOTATIONS: readonly CardTradeLiveAnnotation[] = [];
const NO_TRADES: readonly CardTradeResponse[] = [];
const NO_STORES: readonly StoreOnLists[] = [];

export interface ListMoveCopiesAction {
  count: number;
  onOpen: () => void;
}

export interface ListEntryBrowserProps {
  listId: string;
  kind: ListKind;
  intent: "wish" | "trade" | "organize";
  listTradeDefaults: TradePreference;
  listCurrency: Currency | null;
  rules: ListRule[];
  ruleCombine: ListRuleCombine | null;
  entries: ListEntryDetailResponse[];
  renderTopBar: (selectActions: ReactNode, moveCopies?: ListMoveCopiesAction) => ReactNode;
  showLibrary: boolean;
  onToggleShowLibrary: () => void;
  onRemoveEntry: (entryId: string, cardName: string) => void;
  onQuantityStep: (entryId: string, delta: number) => void;
  onTradeOverrideChange: (
    entryId: string,
    next: TradePreference,
    listCurrencyToSet?: Currency,
  ) => void;
  isRemovePendingFor: (entryId: string) => boolean;
  isQuantityPendingFor: (entryId: string) => boolean;
}

export function ListEntryBrowser({
  listId,
  kind,
  intent,
  listTradeDefaults,
  listCurrency,
  rules,
  ruleCombine,
  entries,
  renderTopBar,
  showLibrary,
  onToggleShowLibrary,
  onRemoveEntry,
  onQuantityStep,
  onTradeOverrideChange,
  isRemovePendingFor,
  isQuantityPendingFor,
}: ListEntryBrowserProps) {
  const rowActions = useOwnCardRowActionsStore<"list">();
  const { dispatchItemToggle } = useStore(rowActions, (state) => state.dispatch);
  const supportsTradePrefs = intent !== "organize";
  const [prefDialogEntryIds, setPrefDialogEntryIds] = useState<string[]>([]);
  // The dialog seeds its fields from the first entry and saves to all of them.
  const prefDialogEntry = entries.find((e) => e.id === prefDialogEntryIds[0]) ?? null;
  const {
    allPrintings,
    sets,
    display,
    showImages,
    groupBy,
    groupDir,
    hasActiveFilters,
    view,
    dataView,
    listPrintings,
    entriesBySideKey,
    filteredPrintingsByCardId,
    priceRangeByCardId,
    availableFilters,
    availableLanguages,
    filterCounts,
    setDisplayLabel,
    totalUniqueCards,
    filteredCount,
    searchAlternatives,
    copiesCountMax,
    entrySourceAvailable,
    userScopedPrintingsByCardId,
    items,
    entryByItemId,
    entryByKey,
    printingByEntryId,
  } = useListEntryBrowserData({ kind, entries, showLibrary });
  const isMobile = useIsMobile();

  // Trade annotations name a printing; card-kind wish entries need the
  // catalog to map that printing back to the card the entry wants.
  const { sidesByPrinting } = useCards();
  const { data: liveTrades } = useLiveTradesByPrinting();
  const { data: userTrades } = useUserTrades();
  const { data: storesOnLists } = useStoresOnLists(intent !== "organize");
  const storeIndex = buildStoreListIndex(storesOnLists ?? NO_STORES, sidesByPrinting);
  const tradeIndex = buildListTradeIndex(
    liveTrades?.annotations ?? NO_TRADE_ANNOTATIONS,
    sidesByPrinting,
    userTrades?.items ?? NO_TRADES,
  );

  // Clear on unmount so a sibling-swap pin from a previous list doesn't leak in.
  useEffect(() => {
    useSiblingOverrideStore.getState().clearScope("list");
    return () => useSiblingOverrideStore.getState().clearScope("list");
  }, []);

  const { setSearch } = useFilterActions();

  const {
    mode,
    selected,
    clearSelection,
    enterSelectMode,
    exitSelectMode,
    selectAll,
    isAllSelected,
    hasSelectableEntries,
    selectionHasRuleEntry,
    moveOpen,
    setMoveOpen,
    moveMode,
    moveSubject,
    actionHasTwoCards,
    handleBulkMove,
    moveEntries,
    movePending,
    removeOpen,
    setRemoveOpen,
    handleBulkRemove,
    actionEntryIds,
    bulkRemove,
    takeOffOpen,
    setTakeOffOpen,
    handleTakeOffKeep,
    handleTakeOffSold,
    disposeCopies,
    takeOffMemberships,
    takeOffReservedCount,
    moveToCollectionOpen,
    setMoveToCollectionOpen,
    moveCopyIds,
    openMoveToCollection,
    addToCollectionRequest,
    openAddToCollection,
    closeAddToCollection,
    openListAction,
    handleSearchAndClose,
    moveTargetLists,
    selectedCard,
    gridSelectedId,
  } = useListEntryBrowserSelection({
    rowActions,
    listId,
    kind,
    intent,
    entries,
    showLibrary,
    view,
    groupBy,
    items,
    entryByItemId,
    entryByKey,
    printingByEntryId,
    setSearch,
    setPrefDialogEntryIds,
    onRemoveEntry,
    onQuantityStep,
    isQuantityPendingFor,
  });

  const siblingsSource = showLibrary
    ? filteredPrintingsByCardId
    : kind === "card"
      ? userScopedPrintingsByCardId
      : filteredPrintingsByCardId;

  const renderCard = (item: CardViewerItem, ctx: CardRenderContext) => (
    <ListGridCell
      printing={item.printing}
      itemId={item.id}
      cardWidth={ctx.cardWidth}
      priority={ctx.priority}
      dataView={dataView}
      view={view}
      kind={kind}
      intent={intent}
      listId={listId}
      selectionHasRuleEntry={selectionHasRuleEntry}
      listTradeDefaults={listTradeDefaults}
      listCurrency={listCurrency}
      mode={mode}
      showLibrary={showLibrary}
      supportsTradePrefs={supportsTradePrefs}
      siblings={view === "cards" ? siblingsSource.get(item.printing.cardId) : undefined}
      display={display}
      showImages={showImages}
      priceRange={priceRangeByCardId?.get(item.printing.cardId)}
      tradeIndex={tradeIndex}
      storeIndex={storeIndex}
    />
  );

  const totalDisplay = view === "copies" && !showLibrary ? entries.length : totalUniqueCards;
  const filteredDisplay = view === "copies" && !showLibrary ? items.length : filteredCount;
  const totalListItems = showLibrary
    ? countPrintings(allPrintings)
    : view === "copies"
      ? entries.length
      : countPrintings(listPrintings);

  const showLibraryButton =
    kind === "copy" ? null : (
      <Toggle
        variant="outline"
        pressed={showLibrary}
        onPressedChange={onToggleShowLibrary}
        title={showLibrary ? m.lists_entry_hide_library() : m.lists_entry_show_library()}
        aria-label={showLibrary ? m.lists_entry_hide_library() : m.lists_entry_show_library()}
      >
        <LibraryBigIcon className="size-4" />
        <span className="hidden sm:inline">{m.collections_grid_library()}</span>
      </Toggle>
    );

  const selectActions = showLibrary ? null : (
    <SelectModeActions
      mode={mode}
      enterLabel={m.cards_manage({ view })}
      isAllSelected={isAllSelected}
      hasSelectableItems={hasSelectableEntries}
      onEnterSelect={enterSelectMode}
      onExitSelect={exitSelectMode}
      onSelectAll={selectAll}
    />
  );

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
      extras={showLibraryButton}
    />
  );

  // The detail pane always fans out to every printing of the card, unlike
  // the in-tile siblings fan which keeps its per-kind scoping.
  const detailPanePrintingsByCardId = userScopedPrintingsByCardId;

  const onListCopyIds = new Set(
    entries.flatMap((entry) => (entry.kind === "copy" ? [entry.copyId] : [])),
  );
  const detailActions =
    kind === "copy" && !showLibrary && rules.some((rule) => rule.kind === "trade")
      ? (printing: Printing) => (
          <RuleKeepSection
            cardId={printing.cardId}
            intent={intent}
            rules={rules}
            ruleCombine={ruleCombine}
            onListCopyIds={onListCopyIds}
          />
        )
      : undefined;

  const rightPane = isMobile ? undefined : (
    <SelectionDetailPane
      items={items}
      printingsByCardId={detailPanePrintingsByCardId}
      showImages={showImages}
      onSearchAndClose={handleSearchAndClose}
      actions={detailActions}
    />
  );

  const shownCopyIds = kind === "copy" && !showLibrary ? visibleCopyIds(items, entryByItemId) : [];
  const headerMoveCopies: ListMoveCopiesAction | undefined =
    kind === "copy"
      ? { count: shownCopyIds.length, onOpen: () => openMoveToCollection(shownCopyIds) }
      : undefined;
  const selectionCopyIds = kind === "copy" ? selectedCopyIds(entryByItemId, selected) : [];
  const ruleLockedReason = selectionHasRuleEntry
    ? kind === "copy"
      ? m.lists_entry_rule_locked_copies()
      : m.lists_entry_rule_locked_cards()
    : undefined;

  const introDismissed = useOnboardingStore((state) => state.dismissedIntros.includes("list"));
  const dismissIntro = useOnboardingStore((state) => state.dismissIntro);

  // Without overriding `view` here the SearchBar falls back to the
  // URL/default ("cards") on printing- and copy-kind lists.
  const filterSearch = useFilterSearch();

  return (
    <CardRowActionsStoreContext value={rowActions}>
      <FilterSearchProvider value={{ ...filterSearch, view }}>
        {renderTopBar(selectActions, headerMoveCopies)}
        <CardBrowserFilterProvider
          searchAlternatives={searchAlternatives}
          availableFilters={availableFilters}
          availableLanguages={availableLanguages}
          filterCounts={filterCounts}
          setDisplayLabel={setDisplayLabel}
          hiddenSections={showLibrary ? undefined : LIST_HIDDEN_FILTER_SECTIONS}
          ownedCountMax={copiesCountMax}
          entrySourceAvailable={entrySourceAvailable}
        >
          <CardViewer
            items={items}
            totalItems={totalListItems}
            setOrder={sets}
            groupBy={groupBy}
            groupDir={groupDir}
            selectedItemId={gridSelectedId}
            siblingPrintings={selectedCard ? siblingsSource.get(selectedCard.cardId) : undefined}
            renderCard={renderCard}
            toolbar={toolbar}
            banner={
              introDismissed ? null : (
                <ListIntroBanner
                  intent={intent}
                  kind={kind}
                  onDismiss={() => dismissIntro("list")}
                />
              )
            }
            rightPane={rightPane}
            addStripHeight={ADD_STRIP_HEIGHT}
            table={{
              actionsColumn: kind === "copy" ? "narrow" : "wide",
              actionsLabel: "",
              selection:
                mode === "select"
                  ? {
                      isPicked: (itemId) => {
                        const entryId = entryByItemId.get(itemId)?.id;
                        return entryId !== undefined && entryId !== null && selected.has(entryId);
                      },
                      onToggle: (itemId) => dispatchItemToggle(itemId),
                    }
                  : undefined,
              actionsCell: (
                <ListActionsCell
                  kind={kind}
                  intent={intent}
                  entryByItemId={entryByItemId}
                  entriesBySideKey={entriesBySideKey}
                  tradeIndex={tradeIndex}
                  storeIndex={storeIndex}
                  supportsTradePrefs={supportsTradePrefs}
                  listTradeDefaults={listTradeDefaults}
                  listCurrency={listCurrency}
                  onEditTradePref={(entryId) => setPrefDialogEntryIds([entryId])}
                  onRemoveEntry={onRemoveEntry}
                  onQuantityStep={onQuantityStep}
                  onTakeOff={
                    kind === "copy" ? (entryId) => openListAction("takeOff", [entryId]) : undefined
                  }
                  isRemovePendingFor={isRemovePendingFor}
                  isQuantityPendingFor={isQuantityPendingFor}
                />
              ),
            }}
          >
            <SelectionDetailOverlays
              items={items}
              printingsByCardId={detailPanePrintingsByCardId}
              showImages={showImages}
              onSearchAndClose={handleSearchAndClose}
              actions={detailActions}
            />
            {mode === "select" && selected.size > 0 && (
              <FloatingActionBar
                selectedCount={selected.size}
                actions={[
                  ...(kind === "copy"
                    ? [
                        {
                          label: m.lists_entry_move_to_collection_action(),
                          icon: <BookOpenIcon />,
                          variant: "default" as const,
                          onClick: () => openMoveToCollection(selectionCopyIds),
                          disabled: selectionCopyIds.length === 0,
                        },
                      ]
                    : []),
                  {
                    label: m.lists_entry_move_action(),
                    icon: <ListIcon />,
                    onClick: () => openListAction("move", [...selected]),
                    disabled: moveEntries.isPending || selectionHasRuleEntry,
                    disabledReason: ruleLockedReason,
                  },
                  {
                    label: m.common_copy(),
                    icon: <CopyIcon />,
                    onClick: () => openListAction("copy", [...selected]),
                    disabled: moveEntries.isPending,
                  },
                  ...(entryAddsCopies(kind)
                    ? [
                        {
                          label: m.lists_entry_add_to_collection_action(),
                          icon: <BookOpenIcon />,
                          onClick: () => openAddToCollection([...selected]),
                        },
                      ]
                    : []),
                  kind === "copy"
                    ? {
                        label: m.lists_entry_take_off(),
                        icon: <XIcon />,
                        variant: "destructive" as const,
                        onClick: () => openListAction("takeOff", [...selected]),
                        disabled:
                          bulkRemove.isPending || disposeCopies.isPending || selectionHasRuleEntry,
                        disabledReason: ruleLockedReason,
                      }
                    : {
                        label: m.lists_entry_remove_action(),
                        icon: <Trash2Icon />,
                        variant: "destructive" as const,
                        onClick: () => openListAction("remove", [...selected]),
                        disabled: bulkRemove.isPending || selectionHasRuleEntry,
                        disabledReason: ruleLockedReason,
                      },
                ]}
                onClear={clearSelection}
              />
            )}
            <MoveToListDialog
              open={moveOpen}
              onOpenChange={setMoveOpen}
              mode={moveMode}
              lists={moveTargetLists}
              source={{ kind, intent }}
              subject={moveSubject}
              selectionCount={actionEntryIds.length}
              selectionHasTwoCards={actionHasTwoCards}
              onConfirm={handleBulkMove}
              isPending={movePending}
            />
            {/* Mounted only while open: it reads collections via a suspense query,
              and mounted-but-closed would suspend into the page's boundary. */}
            {moveToCollectionOpen && (
              <MoveCopiesToCollectionDialog
                listId={listId}
                copyIds={moveCopyIds}
                open={moveToCollectionOpen}
                onOpenChange={setMoveToCollectionOpen}
                onMoved={clearSelection}
              />
            )}
            <AddEntryToCollectionDialog
              request={addToCollectionRequest}
              onClose={closeAddToCollection}
              listId={listId}
            />
            <ListRemoveDialog
              open={removeOpen}
              onOpenChange={setRemoveOpen}
              count={actionEntryIds.length}
              onConfirm={handleBulkRemove}
              isPending={bulkRemove.isPending}
            />
            <TakeOffTradelistDialog
              open={takeOffOpen}
              onOpenChange={setTakeOffOpen}
              count={actionEntryIds.length}
              onKeep={handleTakeOffKeep}
              onSold={handleTakeOffSold}
              isPending={bulkRemove.isPending || disposeCopies.isPending}
              memberships={takeOffMemberships.data}
              membershipsLoading={takeOffMemberships.isLoading}
              reservedCount={takeOffReservedCount}
            />
          </CardViewer>
          {prefDialogEntry && (
            <TradePreferenceDialog
              open={prefDialogEntryIds.length > 0}
              onOpenChange={(next) => {
                if (!next) {
                  setPrefDialogEntryIds([]);
                }
              }}
              cardName={
                prefDialogEntryIds.length === 1
                  ? prefDialogEntry.cardName
                  : m.lists_trade_pref_subject_multi({ count: prefDialogEntryIds.length })
              }
              override={prefDialogEntry.tradeOverride}
              listDefault={listTradeDefaults}
              currency={listCurrency}
              isOverridden={
                prefDialogEntry.tradeOverride.pricePref !== null ||
                prefDialogEntry.tradeOverride.priceAbsoluteCents !== null ||
                prefDialogEntry.tradeOverride.tradeType !== null
              }
              onSave={(next, listCurrencyToSet) => {
                // Only the first call carries the currency; it patches the list, not the entry.
                for (const [index, entryId] of prefDialogEntryIds.entries()) {
                  onTradeOverrideChange(entryId, next, index === 0 ? listCurrencyToSet : undefined);
                }
              }}
            />
          )}
        </CardBrowserFilterProvider>
      </FilterSearchProvider>
    </CardRowActionsStoreContext>
  );
}

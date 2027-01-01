import { legendDisplayName } from "@openrift/shared/card-name";
import type {
  CardTradeLiveAnnotation,
  CardTradeResponse,
} from "@openrift/shared/types/api/card-trade";
import type {
  ListEntryDetailResponse,
  ListIntent,
  ListKind,
} from "@openrift/shared/types/api/list";
import type { Currency, TradePreference } from "@openrift/shared/types/api/trade-preferences";
import type { Printing } from "@openrift/shared/types/catalog";
import { ListIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { memo } from "react";

import { CardCell } from "@/features/cards/components/card-cell";
import { CardCountStrip } from "@/features/cards/components/card-count-strip";
import { CardStrip, StripIconButton } from "@/features/cards/components/card-strip";
import type { CardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCellDisplayState } from "@/features/cards/hooks/use-cell-display-state";
import type { CardRowDispatch } from "@/features/cards/stores/card-row-actions-store";
import {
  useCardRowDispatch,
  useQuantityPending,
} from "@/features/cards/stores/card-row-actions-store";
import { useGridSelectionStore } from "@/features/cards/stores/grid-selection-store";
import { SelectionCheckbox } from "@/features/collections/components/selection-checkbox";
import type { ListEntryDragData } from "@/features/collections/lib/dnd-types";
import { OnLoanChip } from "@/features/groups/components/on-loan-chip";
import { TradePreferenceGridPill } from "@/features/groups/components/trade-preference-grid-pill";
import { TradeStatusChip } from "@/features/groups/components/trade-status-chip";
import { DraggableListEntry } from "@/features/lists/components/draggable-list-entry";
import { ListEntryContextMenu } from "@/features/lists/components/list-entry-context-menu";
import { RuleSourceBadge } from "@/features/lists/components/rule-source-badge";
import { ruleBadgeAction, ruleMenuAction } from "@/features/lists/hooks/rule-entry-actions";
import { entrySelectionId, isRuleSourced } from "@/features/lists/lib/list-entries";
import { manualQuantity } from "@/features/lists/lib/list-entry-writes";
import { entryAddsCopies, ruleEntryRef } from "@/features/lists/lib/list-move";
import type { ListTradeIndex } from "@/features/lists/lib/list-trade-status";
import { listEntryTrades, listEntryTradeStatus } from "@/features/lists/lib/list-trade-status";
import { useListEntriesStore } from "@/features/lists/stores/list-entries-store";
import { StoreOnListChip } from "@/features/stores/components/store-on-list-chip";
import type { EntryStoreHits, StoreListIndex } from "@/features/stores/lib/stores-on-lists";
import { listEntryStoreHits } from "@/features/stores/lib/stores-on-lists";
import type { CardRenderContext } from "@/lib/card-viewer-types";
import { m } from "@/paraglide/messages.js";

const NO_TRADES: readonly CardTradeResponse[] = [];

interface ListGridCellProps {
  printing: Printing;
  itemId: string;
  cardWidth: number;
  priority: boolean;
  dataView: "cards" | "printings";
  view: "cards" | "printings" | "copies";
  kind: ListKind;
  intent: "wish" | "trade" | "organize";
  listId: string;
  listTradeDefaults: TradePreference;
  listCurrency: Currency | null;
  mode: "browse" | "select";
  selectionHasRuleEntry: boolean;
  showLibrary: boolean;
  supportsTradePrefs: boolean;
  siblings: Printing[] | undefined;
  display: CardThumbnailDisplay;
  showImages: boolean;
  priceRange?: { min: number; max: number };
  tradeIndex: ListTradeIndex;
  storeIndex: StoreListIndex;
}

// Every prop must stay primitive or reference-stable, or React.memo below
// stops skipping unchanged cells.
// oxlint-disable-next-line eslint/prefer-arrow-callback -- named for React DevTools
export const ListGridCell = memo(function ListGridCell({
  printing,
  itemId,
  cardWidth,
  priority,
  dataView,
  view,
  kind,
  listId,
  intent,
  listTradeDefaults,
  listCurrency,
  mode,
  selectionHasRuleEntry,
  showLibrary,
  supportsTradePrefs,
  siblings,
  display,
  showImages,
  priceRange,
  tradeIndex,
  storeIndex,
}: ListGridCellProps) {
  const rowDispatch = useCardRowDispatch();
  const {
    dispatchAddEntryToCollection,
    dispatchDropFromRule,
    dispatchItemClick,
    dispatchItemToggle,
    dispatchListBulkAction,
    dispatchMoveCopyToCollection,
    dispatchSetPreference,
    dispatchSiblingClick,
  } = rowDispatch;
  const inCardsView = view === "cards";
  const inSelectMode = mode === "select";

  const { displayPrinting, isSelected, isFlashing } = useCellDisplayState({
    printing,
    itemId,
    siblings,
    scope: "list",
    inCardsView,
  });

  const key = kind === "card" ? printing.cardId : displayPrinting.printingId;
  const entry = useListEntriesStore((s) =>
    showLibrary ? s.entryByKey.get(key) : s.entryByItemId.get(itemId),
  );

  // Rule-derived entries have no list_entries row, so entry.id is null and they
  // can't be edited or removed; they can only be copied, added or excluded.
  const editableEntryId = entry !== undefined && entry.id !== null ? entry.id : null;
  const quantityPending = useQuantityPending(editableEntryId);
  const selectionId = entry ? entrySelectionId(itemId, entry) : null;
  const isItemSelected = useGridSelectionStore(
    (state) => inSelectMode && selectionId !== null && state.selected.has(selectionId),
  );
  // Acting on a selection that holds a rule entry would silently skip it, so the
  // row actions stand down until the selection is narrowed.
  const blockRowActions = isItemSelected && selectionHasRuleEntry;

  const resolvedCtx: CardRenderContext = {
    isSelected,
    isFlashing,
    cardWidth,
    priority,
  };

  const tradeStatus = entry ? listEntryTradeStatus(entry, tradeIndex) : null;
  const trades = tradeStatus ? listEntryTrades(tradeStatus, tradeIndex) : NO_TRADES;
  const storeHits = entry ? listEntryStoreHits(entry, intent, storeIndex) : null;

  const strip = inSelectMode
    ? undefined
    : buildStrip({
        showLibrary,
        kind,
        intent,
        entry,
        displayPrinting,
        listTradeDefaults,
        listCurrency,
        supportsTradePrefs,
        tradeStatus,
        trades,
        storeHits,
        quantityPending,
        rowDispatch,
      });

  const dragData: ListEntryDragData | undefined = entry
    ? {
        type: "list-entry",
        selectionIds: selectionId === null ? [] : [selectionId],
        entryIds: editableEntryId === null ? [] : [editableEntryId],
        ruleEntry: editableEntryId === null ? ruleEntryRef(entry) : undefined,
        copyIds: entry.kind === "copy" ? [entry.copyId] : [],
        fromSelection: isItemSelected,
        sourceListId: listId,
        sourceKind: kind,
        sourceIntent: intent,
        totalQuantity: entry.quantity,
        printing,
        previewPrintings: [],
        cardName: entry.cardName,
      }
    : undefined;
  const dragId =
    editableEntryId === null
      ? `list-rule-entry-${itemId}`
      : `list-entry-${editableEntryId}-${itemId}`;
  const wrap =
    !showLibrary && dragData ? <DraggableListEntry id={dragId} data={dragData} /> : undefined;

  const copyId = entry?.kind === "copy" ? entry.copyId : null;
  const onAddToCollection =
    entryAddsCopies(kind) && selectionId !== null
      ? () => dispatchAddEntryToCollection(selectionId)
      : undefined;
  const contextMenu =
    entry && selectionId !== null && editableEntryId !== null ? (
      <ListEntryContextMenu
        onRemove={
          kind === "copy" || blockRowActions
            ? undefined
            : () => dispatchListBulkAction(selectionId, "remove")
        }
        onTakeOff={
          kind === "copy" && !blockRowActions
            ? () => dispatchListBulkAction(selectionId, "takeOff")
            : undefined
        }
        onMove={blockRowActions ? undefined : () => dispatchListBulkAction(selectionId, "move")}
        onCopy={() => dispatchListBulkAction(selectionId, "copy")}
        onMoveToCollection={copyId ? () => dispatchMoveCopyToCollection(copyId) : undefined}
        onAddToCollection={onAddToCollection}
        onSetPreference={
          supportsTradePrefs && !blockRowActions
            ? () => dispatchSetPreference(selectionId)
            : undefined
        }
      />
    ) : entry && selectionId !== null && !showLibrary ? (
      <ListEntryContextMenu
        onCopy={() => dispatchListBulkAction(selectionId, "copy")}
        onMoveToCollection={copyId ? () => dispatchMoveCopyToCollection(copyId) : undefined}
        onAddToCollection={onAddToCollection}
        {...ruleMenuAction(entry, intent, dispatchDropFromRule)}
      />
    ) : undefined;

  const imageOverlay =
    inSelectMode && entry ? (
      <SelectionCheckbox isSelected={isItemSelected} onToggle={() => dispatchItemToggle(itemId)} />
    ) : undefined;

  return (
    <CardCell
      printing={displayPrinting}
      ctx={resolvedCtx}
      display={display}
      showImages={showImages}
      view={dataView}
      onClick={(clicked, event) =>
        dispatchItemClick(itemId, clicked, {
          shift: event?.shiftKey ?? false,
          ctrl: event?.ctrlKey ?? false,
        })
      }
      onSiblingClick={dispatchSiblingClick}
      siblings={inCardsView ? siblings : undefined}
      priceRange={priceRange}
      dimmed={showLibrary && (entry?.quantity ?? 0) === 0}
      strip={strip}
      imageOverlay={imageOverlay}
      contextMenu={contextMenu}
      wrap={wrap}
    />
  );
});

interface BuildStripArgs {
  showLibrary: boolean;
  kind: ListKind;
  intent: ListIntent;
  entry: ListEntryDetailResponse | undefined;
  displayPrinting: Printing;
  listTradeDefaults: TradePreference;
  listCurrency: Currency | null;
  supportsTradePrefs: boolean;
  tradeStatus: CardTradeLiveAnnotation | null;
  trades: readonly CardTradeResponse[];
  storeHits: EntryStoreHits | null;
  quantityPending: boolean;
  rowDispatch: CardRowDispatch;
}

function buildStrip({
  showLibrary,
  kind,
  intent,
  entry,
  displayPrinting,
  listTradeDefaults,
  listCurrency,
  supportsTradePrefs,
  tradeStatus,
  trades,
  storeHits,
  quantityPending,
  rowDispatch,
}: BuildStripArgs): ReactNode {
  const {
    dispatchDropFromRule,
    dispatchEntryQuantityStep,
    dispatchIncrement,
    dispatchListBulkAction,
    dispatchRemoveEntry,
    dispatchSetPreference,
  } = rowDispatch;
  const tradeChip = (
    <>
      {tradeStatus && (
        <TradeStatusChip
          annotation={tradeStatus}
          trades={trades}
          detail={kind === "copy" ? "word" : "label"}
        />
      )}
      {storeHits && <StoreOnListChip found={storeHits} detail={tradeStatus ? "icon" : "short"} />}
    </>
  );
  if (showLibrary) {
    // The stepper edits only the manual part; the rule's contribution can't be
    // stepped below and shows in the chip instead.
    const manualPart = entry ? manualQuantity(entry) : 0;
    return (
      <CardCountStrip
        count={manualPart}
        icon={ListIcon}
        decrement={{
          onClick: () => {
            if (!entry || entry.id === null) {
              return;
            }
            if (manualPart <= 1) {
              dispatchRemoveEntry(entry.id, entry.cardName);
            } else {
              dispatchEntryQuantityStep(entry.id, -1);
            }
          },
          disabled: manualPart === 0 || quantityPending,
          ariaLabel: m.lists_entry_decrease_aria_list({
            name: legendDisplayName(displayPrinting.card),
          }),
        }}
        increment={{
          onClick: () =>
            entry && entry.id !== null
              ? dispatchEntryQuantityStep(entry.id, 1)
              : dispatchIncrement(displayPrinting),
          disabled: quantityPending,
          ariaLabel: m.lists_entry_add_aria({ name: legendDisplayName(displayPrinting.card) }),
        }}
        extras={
          <>
            {entry && entry.ruleQuantity > 0 && <RuleSourceBadge quantity={entry.ruleQuantity} />}
            {tradeChip}
          </>
        }
      />
    );
  }

  if (!entry) {
    return null;
  }

  if (entry.id === null) {
    const onLoan = entry.kind === "copy" && entry.onLoan;
    return (
      <CardStrip
        center={
          <>
            <RuleSourceBadge
              quantity={kind === "copy" ? undefined : entry.ruleQuantity}
              {...ruleBadgeAction(entry, intent, dispatchDropFromRule)}
            />
            {tradeChip}
            {onLoan && <OnLoanChip count={1} />}
          </>
        }
      />
    );
  }

  // Property narrowing doesn't survive into closures, so entryId is captured
  // as its own const for the handlers below.
  const entryId = entry.id;
  const tradePill = supportsTradePrefs ? (
    <TradePreferenceGridPill
      override={entry.tradeOverride}
      listDefault={listTradeDefaults}
      currency={listCurrency}
      isOverridden={
        entry.tradeOverride.pricePref !== null ||
        entry.tradeOverride.priceAbsoluteCents !== null ||
        entry.tradeOverride.tradeType !== null
      }
      onEdit={() => dispatchSetPreference(entryId)}
    />
  ) : null;

  if (kind === "copy") {
    // A copy on loan can't also be pinned to a trade, but it can still carry
    // an unpinned offer, so the on-loan badge and trade chip aren't exclusive.
    const onLoan = entry.kind === "copy" && entry.onLoan;
    return (
      <CardStrip
        left={
          <>
            {tradeChip}
            {onLoan && <OnLoanChip count={1} />}
          </>
        }
        center={
          <>
            {isRuleSourced(entry.source) && <RuleSourceBadge />}
            {tradePill}
          </>
        }
        right={
          <StripIconButton
            variant="ghost-remove"
            onClick={() => dispatchListBulkAction(entryId, "takeOff")}
            aria-label={m.lists_entry_take_off_aria({ name: entry.cardName })}
          >
            <XIcon />
          </StripIconButton>
        }
      />
    );
  }

  const manualPart = manualQuantity(entry);
  return (
    <CardCountStrip
      count={manualPart}
      icon={ListIcon}
      decrement={{
        onClick: () =>
          manualPart <= 1
            ? dispatchRemoveEntry(entryId, entry.cardName)
            : dispatchEntryQuantityStep(entryId, -1),
        disabled: quantityPending,
        ariaLabel: m.lists_entry_decrease_aria({ name: entry.cardName }),
      }}
      increment={{
        onClick: () => dispatchEntryQuantityStep(entryId, 1),
        disabled: quantityPending,
        ariaLabel: m.lists_entry_increase_aria({ name: entry.cardName }),
      }}
      extras={
        <>
          {entry.ruleQuantity > 0 && <RuleSourceBadge quantity={entry.ruleQuantity} />}
          {tradeChip}
          {tradePill}
        </>
      }
    />
  );
}

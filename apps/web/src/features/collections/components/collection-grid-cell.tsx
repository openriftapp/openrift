import { legendDisplayName } from "@openrift/shared/card-name";
import { copyHasMetadata } from "@openrift/shared/copy-metadata";
import type { Printing } from "@openrift/shared/types/catalog";
import { ArrowDownToLineIcon } from "lucide-react";
import type { ReactNode } from "react";
import { memo } from "react";

import { Button } from "@/components/ui/button";
import { CardCell } from "@/features/cards/components/card-cell";
import { CardCountStrip } from "@/features/cards/components/card-count-strip";
import { OwnedCollectionsPopover } from "@/features/cards/components/card-detail/owned-collections-popover";
import { CatalogCardContextMenu } from "@/features/cards/components/catalog-card-context-menu";
import { WishlistHeart } from "@/features/cards/components/wishlist-heart";
import type { CardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCellDisplayState } from "@/features/cards/hooks/use-cell-display-state";
import { useCardRowDispatch } from "@/features/cards/stores/card-row-actions-store";
import { useGridSelectionStore } from "@/features/cards/stores/grid-selection-store";
import { CollectionCardContextMenu } from "@/features/collections/components/collection-card-context-menu";
import {
  CopyMetadataStrip,
  StackMetadataChip,
} from "@/features/collections/components/copy-metadata-badges";
import { DraggableCard } from "@/features/collections/components/draggable-card";
import { SelectionCheckbox } from "@/features/collections/components/selection-checkbox";
import {
  useCopyRowsForPrintings,
  useTileOwnedCounts,
} from "@/features/collections/hooks/use-owned-count";
import { isStackSelected } from "@/features/collections/lib/stack-selection";
import { tileTradeStatus } from "@/features/collections/lib/tile-trade-status";
import { useDragPreviewStore } from "@/features/collections/stores/drag-preview-store";
import { OnLoanChip } from "@/features/groups/components/on-loan-chip";
import { TradeStatusChip } from "@/features/groups/components/trade-status-chip";
import { useLiveTradesByPrinting } from "@/features/groups/hooks/use-card-trades";
import type { WishEntryFlat } from "@/features/groups/lib/wish-entry";
import type { CardRenderContext } from "@/lib/card-viewer-types";
import { m } from "@/paraglide/messages.js";

interface CollectionGridCellProps {
  printing: Printing;
  itemId: string;
  cardWidth: number;
  priority: boolean;
  dataView: "cards" | "printings";
  mode: "browse" | "select";
  showLibrary: boolean;
  stacked: boolean;
  siblings: Printing[] | undefined;
  collectionId: string | undefined;
  sourceCollectionIsGroup: boolean;
  display: CardThumbnailDisplay;
  showImages: boolean;
  priceRange?: { min: number; max: number };
  wishEntries?: readonly WishEntryFlat[];
  canTake?: boolean;
  addTargetName?: string;
}

// oxlint-disable-next-line eslint/prefer-arrow-callback -- named for React DevTools
export const CollectionGridCell = memo(function CollectionGridCell({
  printing,
  itemId,
  cardWidth,
  priority,
  dataView,
  mode,
  showLibrary,
  stacked,
  siblings,
  collectionId,
  sourceCollectionIsGroup,
  display,
  showImages,
  priceRange,
  wishEntries,
  canTake,
  addTargetName,
}: CollectionGridCellProps) {
  const {
    dispatchDecrement,
    dispatchIncrement,
    dispatchItemClick,
    dispatchItemToggle,
    dispatchOpenVariants,
    dispatchSiblingClick,
    dispatchTake,
  } = useCardRowDispatch();
  const inCardsView = dataView === "cards";

  const { displayPrinting, isSelected, isFlashing } = useCellDisplayState({
    printing,
    itemId,
    siblings,
    scope: "collection",
    inCardsView,
  });

  const siblingIds =
    inCardsView && siblings ? siblings.map((s) => s.printingId) : [displayPrinting.printingId];
  const {
    count: ownedCount,
    total: cardTotalInCollection,
    totalCount: totalInCollection,
  } = useTileOwnedCounts(displayPrinting.printingId, siblingIds, true, collectionId);

  const { data: cardCopies } = useCopyRowsForPrintings(siblingIds, true, collectionId);
  const cardCopyIds = cardCopies?.map((copy) => copy.id);
  const copyCount = cardCopies?.length ?? 0;
  const hasCopiesInScope = copyCount > 0;
  const proxyCount = stacked ? (cardCopies?.filter((copy) => copy.isProxy).length ?? 0) : 0;
  const originalCount = copyCount - proxyCount;
  const stackComposition =
    proxyCount > 0 ? (
      <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-1 text-[10px] leading-tight">
        <span
          aria-hidden
          className="bg-muted-foreground/30 h-1 w-8 shrink-0 overflow-hidden rounded-full"
        >
          <span
            className="block h-full rounded-full bg-[#6dc9c7]"
            style={{ width: `${(originalCount / copyCount) * 100}%` }}
          />
        </span>
        <span>
          {m.collections_stack_originals({ count: originalCount })}
          {" · "}
          {m.collections_stack_proxies({ count: proxyCount })}
        </span>
      </div>
    ) : undefined;

  const onLoanCopies = stacked ? (cardCopies?.filter((copy) => copy.onLoan) ?? []) : [];
  const onLoanCount = onLoanCopies.filter(
    (copy) => copy.printingId === displayPrinting.printingId,
  ).length;
  const onLoanChip =
    onLoanCopies.length > 0 ? (
      <OnLoanChip count={onLoanCount} totalCount={inCardsView ? onLoanCopies.length : undefined} />
    ) : undefined;

  const { data: liveTrades } = useLiveTradesByPrinting();
  const tradeStatus = tileTradeStatus({
    annotations: liveTrades?.annotations,
    copies: cardCopies,
    printingId: displayPrinting.printingId,
    siblingIds,
    withSiblingTotal: inCardsView,
    isGroupCollection: sourceCollectionIsGroup,
  });
  const tradeChip =
    stacked && tradeStatus ? (
      <TradeStatusChip
        annotation={tradeStatus.annotation}
        totalCount={tradeStatus.totalCount}
        title={tradeStatus.title}
      />
    ) : undefined;

  const effectiveCopyIds = cardCopyIds ?? [];
  const isItemSelected = useGridSelectionStore(
    (state) =>
      mode === "select" && isStackSelected(stacked, itemId, effectiveCopyIds, state.selected),
  );

  const resolvedCtx: CardRenderContext = {
    isSelected,
    isFlashing,
    cardWidth,
    priority,
  };

  const openLocations =
    ownedCount > 0 || (inCardsView && (siblings?.length ?? 0) > 1)
      ? (event: { currentTarget: HTMLElement }) =>
          dispatchOpenVariants(displayPrinting, event.currentTarget, "add")
      : undefined;

  const wished = wishEntries?.reduce((sum, entry) => sum + entry.quantity, 0) ?? 0;
  const takeAllCount = wished > 0 ? Math.min(wished, ownedCount) : 0;
  const boxExtras =
    wished > 0 || canTake ? (
      <>
        {wished > 0 && wishEntries && <WishlistHeart entries={wishEntries} />}
        {canTake && (
          <Button
            type="button"
            tabIndex={-1}
            size="icon-xs"
            variant="ghost"
            onClick={(event) => {
              event.stopPropagation();
              dispatchTake(itemId, 1, displayPrinting);
            }}
            aria-label={m.collections_cell_take_copy_of({
              name: legendDisplayName(displayPrinting.card),
            })}
            title={m.collections_menu_take_one()}
          >
            <ArrowDownToLineIcon />
          </Button>
        )}
      </>
    ) : undefined;

  const singleCopy = stacked ? undefined : cardCopies?.find((copy) => copy.id === itemId);
  const annotatedCount = stacked
    ? (cardCopies?.filter((copy) => copyHasMetadata({ ...copy, isProxy: false })).length ?? 0)
    : 0;
  const metadataChip =
    annotatedCount > 0 ? (
      <StackMetadataChip itemId={itemId} annotatedCount={annotatedCount} />
    ) : undefined;

  let strip: ReactNode | undefined;
  if (!stacked) {
    strip = <CopyMetadataStrip copy={singleCopy} tradeAnnotation={tradeStatus?.annotation} />;
  } else if (mode === "browse") {
    strip = (
      <CardCountStrip
        count={ownedCount}
        totalCount={totalInCollection}
        decrement={
          ownedCount > 0
            ? {
                onClick: (event) => dispatchDecrement(displayPrinting, event.currentTarget),
                ariaLabel: m.collections_cell_remove({
                  name: legendDisplayName(displayPrinting.card),
                }),
              }
            : undefined
        }
        increment={{
          onClick: () => dispatchIncrement(displayPrinting),
          ariaLabel: m.collections_cell_add({ name: legendDisplayName(displayPrinting.card) }),
        }}
        onPillClick={openLocations}
        pillAriaLabel={
          openLocations
            ? ownedCount > 0
              ? m.collections_cell_variants_and_collections({
                  name: legendDisplayName(displayPrinting.card),
                })
              : m.collections_cell_choose_variant({
                  name: legendDisplayName(displayPrinting.card),
                })
            : undefined
        }
        extras={
          onLoanChip || tradeChip || metadataChip || boxExtras ? (
            <>
              {onLoanChip}
              {tradeChip}
              {metadataChip}
              {boxExtras}
            </>
          ) : undefined
        }
      />
    );
  } else if (ownedCount > 0 || cardTotalInCollection > 0) {
    strip = (
      <CardCountStrip
        count={ownedCount}
        totalCount={totalInCollection}
        pillOverride={
          <OwnedCollectionsPopover
            printingId={displayPrinting.printingId}
            cardName={legendDisplayName(displayPrinting.card)}
            printing={displayPrinting}
            count={ownedCount}
            totalCount={totalInCollection}
            pairedSideName={displayPrinting.pairedSide?.cardName}
            siblings={inCardsView ? siblings : undefined}
          />
        }
        extras={
          onLoanChip || tradeChip || metadataChip ? (
            <>
              {onLoanChip}
              {tradeChip}
              {metadataChip}
            </>
          ) : undefined
        }
      />
    );
  }

  const dragPreview = useDragPreviewStore((s) => s.preview);
  const ownCopyIds = stacked ? effectiveCopyIds : [itemId];
  const isStackDrag = !isItemSelected && stacked && ownCopyIds.length > 1;
  const previewPrintings = dragPreview.length > 0 ? dragPreview : [displayPrinting];
  const sourceAllGroupCopies = ownCopyIds.length > 0 && sourceCollectionIsGroup;
  const wrap =
    ownCopyIds.length > 0 ? (
      <DraggableCard
        id={itemId}
        copyIds={ownCopyIds}
        fromSelection={isItemSelected}
        isStackDrag={isStackDrag}
        printing={displayPrinting}
        previewPrintings={previewPrintings}
        sourceCollectionId={collectionId}
        sourceAllGroupCopies={sourceAllGroupCopies}
      />
    ) : undefined;

  const handleClick = (clicked: Printing, event?: { shiftKey: boolean; ctrlKey: boolean }) => {
    dispatchItemClick(itemId, clicked, {
      shift: event?.shiftKey ?? false,
      ctrl: event?.ctrlKey ?? false,
    });
  };

  const imageOverlay =
    mode === "select" && hasCopiesInScope ? (
      <SelectionCheckbox isSelected={isItemSelected} onToggle={() => dispatchItemToggle(itemId)} />
    ) : undefined;

  return (
    <CardCell
      printing={displayPrinting}
      ctx={resolvedCtx}
      display={display}
      showImages={showImages}
      view={dataView}
      onClick={handleClick}
      onSiblingClick={(p) => dispatchSiblingClick(p)}
      siblings={inCardsView ? siblings : undefined}
      priceRange={showLibrary ? priceRange : undefined}
      dimmed={stacked ? originalCount === 0 : singleCopy?.isProxy}
      strip={strip}
      belowLabel={stackComposition}
      imageOverlay={imageOverlay}
      contextMenu={
        hasCopiesInScope ? (
          <CollectionCardContextMenu
            itemId={itemId}
            printing={displayPrinting}
            canTake={canTake}
            takeAllCount={takeAllCount}
            stacked={stacked}
            canLend={!sourceCollectionIsGroup}
          />
        ) : (
          <CatalogCardContextMenu
            printing={displayPrinting}
            canWish
            addTargetName={addTargetName}
          />
        )
      }
      wrap={wrap}
    />
  );
});

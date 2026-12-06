import { legendDisplayName } from "@openrift/shared/card-name";
import type { Printing } from "@openrift/shared/types/catalog";
import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { memo } from "react";

import { CardCell } from "@/features/cards/components/card-cell";
import { CardCountStrip } from "@/features/cards/components/card-count-strip";
import { OwnedCollectionsPopover } from "@/features/cards/components/card-detail/owned-collections-popover";
import { CatalogCardContextMenu } from "@/features/cards/components/catalog-card-context-menu";
import { WishlistButton } from "@/features/cards/components/wishlist-heart";
import type { CardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { useCellDisplayState } from "@/features/cards/hooks/use-cell-display-state";
import { cardPageHref } from "@/features/cards/lib/card-page-href";
import { useCardRowDispatch } from "@/features/cards/stores/card-row-actions-store";
import { useTileOwnedCounts } from "@/features/collections/hooks/use-owned-count";
import type { WishEntryFlat } from "@/features/groups/lib/wish-entry";
import type { CardRenderContext } from "@/lib/card-viewer-types";
import { m } from "@/paraglide/messages.js";

const EMPTY_WISH_ENTRIES: readonly WishEntryFlat[] = [];

interface BrowserCardCellProps {
  printing: Printing;
  itemId: string;
  siblings: Printing[] | undefined;
  cardWidth: number;
  priority: boolean;
  showImages: boolean;
  view: "cards" | "printings";
  display: CardThumbnailDisplay;
  priceRange: { min: number; max: number } | undefined;
  showStrip: boolean;
  canAdd: boolean;
  canWish: boolean;
  addTargetName?: string;
  wishEntries?: readonly WishEntryFlat[];
  inCardsView: boolean;
}

// Every prop must stay primitive or reference-stable; a fresh object literal
// here defeats the memo below.
// oxlint-disable-next-line eslint/prefer-arrow-callback -- named for React DevTools
export const BrowserCardCell = memo(function BrowserCardCell({
  printing,
  itemId,
  siblings,
  cardWidth,
  priority,
  showImages,
  view,
  display,
  priceRange,
  showStrip,
  canAdd,
  canWish,
  addTargetName,
  wishEntries,
  inCardsView,
}: BrowserCardCellProps) {
  const {
    dispatchAddToWishlist,
    dispatchDecrement,
    dispatchIncrement,
    dispatchOpenVariants,
    dispatchRowClick,
    dispatchSiblingClick,
  } = useCardRowDispatch();
  const router = useRouter();
  const { displayPrinting, isSelected, isFlashing } = useCellDisplayState({
    printing,
    itemId,
    siblings,
    scope: "cards",
    inCardsView,
  });

  const siblingIds = siblings?.map((sibling) => sibling.printingId);
  const {
    count: ownedCount,
    total: cardTotal,
    totalCount,
  } = useTileOwnedCounts(displayPrinting.printingId, siblingIds, showStrip);

  const openLocations =
    canAdd && (ownedCount > 0 || (inCardsView && (siblings?.length ?? 0) > 1))
      ? (event: { currentTarget: HTMLElement }) =>
          dispatchOpenVariants(displayPrinting, event.currentTarget, "add")
      : undefined;

  const cardName = legendDisplayName(displayPrinting.card);
  const wishSlot = canWish ? (
    <WishlistButton
      entries={wishEntries ?? EMPTY_WISH_ENTRIES}
      cardName={cardName}
      onAdd={() => dispatchAddToWishlist(displayPrinting)}
    />
  ) : undefined;

  let strip: ReactNode | undefined;
  if (showStrip) {
    strip = (
      <CardCountStrip
        extras={wishSlot}
        count={ownedCount}
        totalCount={totalCount}
        pillOverride={
          openLocations ? undefined : (
            <OwnedCollectionsPopover
              printingId={displayPrinting.printingId}
              cardName={cardName}
              printing={displayPrinting}
              count={ownedCount}
              totalCount={totalCount}
              siblings={inCardsView ? siblings : undefined}
              pairedSideName={displayPrinting.pairedSide?.cardName}
            />
          )
        }
        onPillClick={openLocations}
        pillAriaLabel={
          openLocations
            ? ownedCount > 0
              ? m.cards_cell_variants_and_collections({ name: cardName })
              : m.cards_cell_choose_variant({ name: cardName })
            : undefined
        }
        decrement={
          canAdd && ownedCount > 0
            ? {
                onClick: (event) => dispatchDecrement(displayPrinting, event.currentTarget),
                ariaLabel: `Remove ${cardName}`,
              }
            : undefined
        }
        increment={
          canAdd
            ? {
                onClick: () => dispatchIncrement(displayPrinting),
                ariaLabel: `Add ${cardName}`,
              }
            : undefined
        }
      />
    );
  }

  const ctx: CardRenderContext = { isSelected, isFlashing, cardWidth, priority };
  return (
    <CardCell
      printing={displayPrinting}
      ctx={ctx}
      display={display}
      showImages={showImages}
      view={view}
      onClick={dispatchRowClick}
      onSiblingClick={dispatchSiblingClick}
      href={cardPageHref(router, displayPrinting)}
      siblings={inCardsView ? siblings : undefined}
      priceRange={priceRange}
      dimmed={showStrip && cardTotal === 0}
      strip={strip}
      contextMenu={
        <CatalogCardContextMenu
          printing={displayPrinting}
          canWish={canWish}
          addTargetName={addTargetName}
        />
      }
    />
  );
});

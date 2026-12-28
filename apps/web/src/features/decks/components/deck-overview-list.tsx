import { useDraggable } from "@dnd-kit/core";
import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import { deckCardKey } from "@openrift/shared/deck-cards";
import type { DeckViolation } from "@openrift/shared/deck-rules";
import { formatHasSideboard, SIDEBOARD_MAXIMUM, totalQuantity } from "@openrift/shared/deck-rules";
import { isSingleSlotZone, isZoneShown, zoneExpected } from "@openrift/shared/deck-zones";
import { enumLabel } from "@openrift/shared/enum-label";
import type { LabelMap } from "@openrift/shared/enum-label";
import { setIndexById } from "@openrift/shared/set-order";
import type { DeckFormat, DeckZone } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { WellKnown } from "@openrift/shared/well-known";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  CheckIcon,
  CopyIcon,
  HandHeartIcon,
  LockIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CardMiniRow } from "@/features/cards/components/card-mini-row";
import { OwnedCardBreakdown } from "@/features/cards/components/owned-card-breakdown";
import type { SortGroupOption } from "@/features/cards/components/sort-group-controls";
import { useCards } from "@/features/cards/hooks/use-cards";
import type { CardOpenTarget, HoverHandler } from "@/features/cards/lib/card-row-interactions";
import { cardHoverProps, rowActivateProps } from "@/features/cards/lib/card-row-interactions";
import { pricesQueryOptions } from "@/features/cards/lib/prices-queries";
import { distinctPrintingCode } from "@/features/cards/lib/printing-search-link";
import { DeckCardGroupHeader } from "@/features/decks/components/deck-card-group-header";
import { DeckCardPageLink } from "@/features/decks/components/deck-card-page-link";
import { DeckOwnershipSummary } from "@/features/decks/components/deck-ownership-summary";
import { EnergyGlyph, PowerPips } from "@/features/decks/components/deck-stat-glyphs";
import {
  DeckZoneHeader,
  ZoneEmptyStrip,
  ZoneIssuesPopover,
} from "@/features/decks/components/deck-zone-header";
import { toOwnershipPrinting } from "@/features/decks/hooks/use-deck-ownership";
import { useDeckZoneDrop } from "@/features/decks/hooks/use-deck-zone-drop";
import type { BattlefieldPlanTag } from "@/features/decks/lib/battlefield-plan-tags";
import { orderByBattlefieldPlan } from "@/features/decks/lib/battlefield-plan-tags";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckCardGroup, DeckOverviewGroup } from "@/features/decks/lib/deck-card-group";
import { copyRowGroups, groupDeckCards } from "@/features/decks/lib/deck-card-group";
import { GROUPED_ZONES } from "@/features/decks/lib/deck-card-sort";
import type { DeckCardDragData } from "@/features/decks/lib/deck-dnd-data";
import { DRAG_SOURCE_ZONES } from "@/features/decks/lib/deck-dnd-data";
import { copyOwnershipStatus, zoneShowsAllCopies } from "@/features/decks/lib/deck-overview-derive";
import type {
  DeckListSortContext,
  DeckOverviewSort,
} from "@/features/decks/lib/deck-overview-list-sort";
import { sortDeckOverviewList } from "@/features/decks/lib/deck-overview-list-sort";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import type { StatsFocus } from "@/features/decks/lib/deck-stats-focus";
import { cardMatchesStatsFocus } from "@/features/decks/lib/deck-stats-focus";
import { zoneEmptyHint } from "@/features/decks/lib/deck-zone-labels";
import { DECK_ZONE_ORDER } from "@/features/decks/lib/deck-zone-order";
import { useBorrowedLenders } from "@/features/groups/hooks/use-loans";
import type { BorrowedLender } from "@/features/groups/lib/loan-derivation";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useEnumOrders, useZoneOrder } from "@/hooks/use-enums";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { formatterForMarketplace } from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

type OwnershipPrinting = NonNullable<CardOwnership["displayPrinting"]>;

interface RowPrinting {
  printing: OwnershipPrinting | undefined;
  price: number | undefined;
  hoverPrintingId: string | null;
}

/**
 * A row is right-packed around its `flex-1` name; a cell rendered on only
 * some rows shifts later columns out of line with their neighbours.
 */
interface ReservedCells {
  proxies: boolean;
  lock: boolean;
  borrowed: boolean;
  price: boolean;
}

export function reservedListCells(
  cards: readonly DeckBuilderCard[],
  getEntry: (card: DeckBuilderCard) => CardOwnership | undefined,
  options: {
    showOwnership: boolean;
    showPrices: boolean;
    getPrice: (card: DeckBuilderCard) => number | undefined;
  },
): ReservedCells {
  const { showOwnership, showPrices, getPrice } = options;
  return {
    proxies: showOwnership && cards.some((card) => (getEntry(card)?.proxies ?? 0) > 0),
    lock: showOwnership && cards.some((card) => (getEntry(card)?.locked ?? 0) > 0),
    borrowed: showOwnership && cards.some((card) => (getEntry(card)?.borrowed ?? 0) > 0),
    price: showPrices && cards.some((card) => getPrice(card) !== undefined),
  };
}

interface ListRowCopy {
  card: DeckBuilderCard;
  copyIndex?: number;
}

export function listRowCopies(cards: readonly DeckBuilderCard[], perCopy: boolean): ListRowCopy[] {
  if (!perCopy) {
    return cards.map((card) => ({ card }));
  }
  return cards.flatMap((card) =>
    Array.from({ length: card.quantity }, (_, copyIndex) => ({ card, copyIndex })),
  );
}

export function deckOverviewSortOptions(): SortGroupOption<DeckOverviewSort>[] {
  return [
    { value: "default", label: m.decks_overview_sort_curve() },
    { value: "id", label: m.decks_overview_sort_id() },
    { value: "name", label: m.common_name() },
    { value: "energy", label: m.decks_overview_group_energy() },
    { value: "price", label: m.decks_overview_sort_price() },
    { value: "rarity", label: m.decks_overview_sort_rarity() },
    { value: "ownership", label: m.decks_overview_group_ownership() },
  ];
}

interface DeckOverviewListProps {
  countsOnlyUnfinished?: boolean;
  cards: DeckBuilderCard[];
  format: DeckFormat;
  violations: DeckViolation[];
  getEntry: (card: DeckBuilderCard) => CardOwnership | undefined;
  showOwnership: boolean;
  showPrices: boolean;
  showAllCopies: boolean;
  showAllRuneCopies: boolean;
  copyPrintingIdFor?: (card: DeckBuilderCard, copyIndex: number) => string | undefined;
  marketplace: Marketplace;
  sortBy: DeckOverviewSort;
  sortDir: "asc" | "desc";
  groupBy: DeckOverviewGroup;
  groupDir: "asc" | "desc";
  statsFocus?: StatsFocus | null;
  onHoverCard?: HoverHandler;
  onCardClick?: (card: CardOpenTarget) => void;
  ownedPrintingFor?: (cardId: string) => OwnershipPrinting | undefined;
  resolveHoverPrintingId?: (cardId: string, preferredPrintingId: string | null) => string | null;
  draggable?: boolean;
  onZoneClick?: (zone: DeckZone) => void;
  tokensSlot?: React.ReactNode;
  planTags?: ReadonlyMap<string, BattlefieldPlanTag>;
}

export function DeckOverviewList({
  cards,
  format,
  violations,
  getEntry,
  showOwnership,
  showPrices,
  showAllCopies,
  showAllRuneCopies,
  copyPrintingIdFor,
  marketplace,
  sortBy,
  sortDir,
  groupBy,
  groupDir,
  statsFocus,
  onHoverCard,
  onCardClick,
  ownedPrintingFor,
  resolveHoverPrintingId,
  draggable = false,
  onZoneClick,
  tokensSlot,
  planTags,
  countsOnlyUnfinished = false,
}: DeckOverviewListProps) {
  const { zoneLabels } = useZoneOrder();
  const isRowDimmed = (card: DeckBuilderCard) =>
    statsFocus !== null && statsFocus !== undefined && !cardMatchesStatsFocus(card, statsFocus);
  const { orders, labels } = useEnumOrders();
  const { sets, printingsByCardId } = useCards();
  const domainColors = useDomainColors();
  const isMobile = useIsMobile();
  const fmtPrice = formatterForMarketplace(marketplace);
  const dragEnabled = draggable && !isMobile;

  // Non-suspending: this map is shared with every other price consumer and
  // usually already warm.
  const { data: prices } = useQuery(pricesQueryOptions);

  const resolveRowPrinting = (
    card: DeckBuilderCard,
    entry: CardOwnership | undefined,
    copyIndex?: number,
  ): RowPrinting => {
    const copyId = copyIndex === undefined ? undefined : copyPrintingIdFor?.(card, copyIndex);
    const copyPrinting = copyId
      ? printingsByCardId.get(card.cardId)?.find((printing) => printing.printingId === copyId)
      : undefined;
    if (copyPrinting) {
      return {
        printing: toOwnershipPrinting(copyPrinting),
        price: prices?.get(copyPrinting.printingId, marketplace),
        hoverPrintingId: copyPrinting.printingId,
      };
    }
    const owned = ownedPrintingFor?.(card.cardId);
    return {
      printing: owned ?? entry?.displayPrinting,
      price:
        owned && prices
          ? prices.get(owned.id, marketplace)
          : (entry?.cheapestPrice ?? entry?.displayPrice),
      hoverPrintingId:
        resolveHoverPrintingId?.(card.cardId, card.preferredPrintingId) ?? card.preferredPrintingId,
    };
  };

  const { data: borrowedLenders } = useBorrowedLenders();
  const reserved = reservedListCells(cards, getEntry, {
    showOwnership,
    showPrices,
    getPrice: (card) => resolveRowPrinting(card, getEntry(card)).price,
  });

  const sortContext: DeckListSortContext = {
    getEntry,
    rarityOrder: orders.rarities,
    setIndexById: setIndexById(sets),
    getRowPrice: (card) => resolveRowPrinting(card, getEntry(card)).price,
    getRowRarity: (card) => resolveRowPrinting(card, getEntry(card)).printing?.rarity,
    getRowPrinting: (card) => resolveRowPrinting(card, getEntry(card)).printing,
  };

  const groupCards = (zoneCards: DeckBuilderCard[]): DeckCardGroup[] =>
    groupDeckCards(zoneCards, groupBy, groupDir, {
      typeLabels: labels.cardTypes,
      domainLabels: labels.domains,
      domainOrder: orders.domains,
      getEntry,
    });

  const editing = onZoneClick !== undefined;
  const zoneVisible = (zone: DeckZone, count: number) => {
    if (count > 0) {
      return true;
    }
    if (!editing) {
      return false;
    }
    return zone !== WellKnown.deckZone.OVERFLOW && isZoneShown(zone, format, cards);
  };

  const zones = DECK_ZONE_ORDER.map((zone) => ({
    zone,
    cards: cards.filter((card) => card.zone === zone),
  })).filter((entry) => zoneVisible(entry.zone, entry.cards.length));

  const renderZone = ({ zone, cards: zoneCards }: (typeof zones)[number]) => {
    const quantity = totalQuantity(zoneCards);
    const perCopy = zoneShowsAllCopies(zone, showAllCopies, showAllRuneCopies);
    const expected = zoneExpected(zone, format, cards);
    const showExpected =
      expected !== undefined &&
      (zone !== WellKnown.deckZone.SIDEBOARD || formatHasSideboard(format));
    const zoneViolations = violations.filter(
      (violation) => violation.zone === zone && !violation.cardId,
    );
    const hideCount =
      zoneViolations.length === 0 &&
      showExpected &&
      quantity === expected &&
      (countsOnlyUnfinished || isSingleSlotZone(zone));
    const cardViolations = new Map<string, string>();
    for (const violation of violations) {
      if (violation.zone === zone && violation.cardId && !cardViolations.has(violation.cardId)) {
        cardViolations.set(violation.cardId, violation.message);
      }
    }

    const rowsDraggable = dragEnabled && DRAG_SOURCE_ZONES.has(zone);

    return (
      <ZoneSection key={zone} zone={zone} format={format} allCards={cards} droppable={dragEnabled}>
        <DeckZoneHeader label={enumLabel(zoneLabels, zone)}>
          {zoneViolations.length > 0 && (
            <ZoneIssuesPopover zoneLabel={enumLabel(zoneLabels, zone)} issues={zoneViolations} />
          )}
          {!hideCount && (
            <span
              className={cn(
                "ml-auto text-xs tabular-nums",
                zoneViolations.length > 0
                  ? "text-destructive"
                  : showExpected && quantity === expected
                    ? "text-success"
                    : "text-muted-foreground",
              )}
            >
              {quantity}
              {showExpected && quantity !== expected && `/${expected}`}
            </span>
          )}
        </DeckZoneHeader>

        {zoneCards.length === 0 ? null : GROUPED_ZONES.has(zone) ? (
          <GroupedRows
            groups={groupCards(zoneCards)}
            groupBy={groupBy}
            sortBy={sortBy}
            sortDir={sortDir}
            sortContext={sortContext}
            rarityLabels={labels.rarities}
            domainLabels={labels.domains}
            domainColors={domainColors}
            showOwnership={showOwnership}
            reserved={reserved}
            borrowedLenders={borrowedLenders}
            fmtPrice={fmtPrice}
            resolveRowPrinting={resolveRowPrinting}
            cardViolations={cardViolations}
            isDimmed={isRowDimmed}
            onHoverCard={onHoverCard}
            onCardClick={onCardClick}
            draggable={rowsDraggable}
            perCopy={perCopy}
            groupDir={groupDir}
          />
        ) : (
          <div className="flex flex-col gap-0.5">
            {listRowCopies(
              zone === WellKnown.deckZone.BATTLEFIELD && planTags
                ? orderByBattlefieldPlan(
                    sortDeckOverviewList(zoneCards, sortBy, sortDir, sortContext),
                    planTags,
                  )
                : sortDeckOverviewList(zoneCards, sortBy, sortDir, sortContext),
              perCopy,
            ).map(({ card, copyIndex }) => (
              <ListRow
                key={`${deckCardKey(card)}-${copyIndex ?? "all"}`}
                card={card}
                copyIndex={copyIndex}
                entry={sortContext.getEntry(card)}
                rarityLabels={labels.rarities}
                domainLabels={labels.domains}
                domainColors={domainColors}
                showOwnership={showOwnership}
                reserved={reserved}
                borrowedLenders={borrowedLenders}
                fmtPrice={fmtPrice}
                resolveRowPrinting={resolveRowPrinting}
                violationMessage={cardViolations.get(card.cardId)}
                planTag={planTags?.get(card.cardId)?.label}
                dimmed={isRowDimmed(card)}
                onHoverCard={onHoverCard}
                onCardClick={onCardClick}
                draggable={rowsDraggable}
              />
            ))}
          </div>
        )}

        {onZoneClick &&
          (format === WellKnown.deckFormat.FREEFORM ||
            quantity <
              (expected ??
                (zone === WellKnown.deckZone.SIDEBOARD
                  ? SIDEBOARD_MAXIMUM
                  : Number.POSITIVE_INFINITY))) && (
            <ZoneAddRow
              zone={zone}
              format={format}
              isEmpty={zoneCards.length === 0}
              onClick={() => onZoneClick(zone)}
            />
          )}
      </ZoneSection>
    );
  };

  return (
    <div className="w-full columns-[30rem] gap-x-10">
      {zones.map((entry) => renderZone(entry))}
      {tokensSlot}
    </div>
  );
}

// Exported for the tokens band, which isn't a zone but shares this flow.
export const DECK_LIST_SECTION_CLASS =
  "mb-6 flex break-inside-avoid flex-col gap-1.5 rounded-md transition-all";

/**
 * Empty Runes stays non-interactive: runes auto-fill from the Legend, so the
 * row states that instead. The section header still opens the zone.
 */
function ZoneAddRow({
  zone,
  format,
  isEmpty,
  onClick,
}: {
  zone: DeckZone;
  format: DeckFormat;
  isEmpty: boolean;
  onClick: () => void;
}) {
  const { zoneLabels } = useZoneOrder();
  const hint = zoneEmptyHint(zone, format);
  if (isEmpty && zone === WellKnown.deckZone.RUNES) {
    return <ZoneEmptyStrip>{hint}</ZoneEmptyStrip>;
  }
  return (
    <Button
      size="xs"
      type="button"
      variant="dashed"
      onClick={onClick}
      aria-label={
        isEmpty ? hint : m.decks_overview_zone_add_to({ zone: enumLabel(zoneLabels, zone) })
      }
      className="h-auto w-full justify-start gap-1.5 px-2 py-1.5 font-normal whitespace-normal"
    >
      <PlusIcon className="size-3.5 shrink-0" />
      <span>{isEmpty ? hint : m.decks_overview_zone_add_cards()}</span>
    </Button>
  );
}

/**
 * Split in two so the dnd hooks never run on the read-only share page, which
 * renders the list outside any DndContext.
 */
function ZoneSection({
  zone,
  format,
  allCards,
  droppable,
  children,
}: {
  zone: DeckZone;
  format: DeckFormat;
  allCards: DeckBuilderCard[];
  droppable: boolean;
  children: React.ReactNode;
}) {
  if (droppable) {
    return (
      <DroppableZoneSection zone={zone} format={format} allCards={allCards}>
        {children}
      </DroppableZoneSection>
    );
  }
  return <section className={DECK_LIST_SECTION_CLASS}>{children}</section>;
}

function DroppableZoneSection({
  zone,
  format,
  allCards,
  children,
}: {
  zone: DeckZone;
  format: DeckFormat;
  allCards: DeckBuilderCard[];
  children: React.ReactNode;
}) {
  const { dropRef, isOver, dropDisabled } = useDeckZoneDrop({
    id: `overview-list-zone-${zone}`,
    zone,
    allCards,
    format,
  });

  return (
    <section
      ref={dropRef}
      data-deck-drop-zone={zone}
      className={cn(
        DECK_LIST_SECTION_CLASS,
        isOver && !dropDisabled && "ring-primary/60 ring-2 ring-offset-2",
        dropDisabled && "opacity-40",
      )}
    >
      {children}
    </section>
  );
}

function GroupedRows({
  groups,
  groupBy,
  sortBy,
  sortDir,
  sortContext,
  rarityLabels,
  domainLabels,
  domainColors,
  showOwnership,
  reserved,
  borrowedLenders,
  fmtPrice,
  resolveRowPrinting,
  cardViolations,
  isDimmed,
  onHoverCard,
  onCardClick,
  draggable,
  perCopy,
  groupDir,
}: {
  groups: DeckCardGroup[];
  groupBy: DeckOverviewGroup;
  sortBy: DeckOverviewSort;
  sortDir: "asc" | "desc";
  sortContext: DeckListSortContext;
  rarityLabels: LabelMap;
  domainLabels: LabelMap;
  domainColors: Record<string, string>;
  showOwnership: boolean;
  reserved: ReservedCells;
  borrowedLenders?: Record<string, BorrowedLender[]>;
  fmtPrice: (cents: number) => string;
  resolveRowPrinting: (
    card: DeckBuilderCard,
    entry: CardOwnership | undefined,
    copyIndex?: number,
  ) => RowPrinting;
  cardViolations: ReadonlyMap<string, string>;
  isDimmed: (card: DeckBuilderCard) => boolean;
  onHoverCard?: HoverHandler;
  onCardClick?: (card: CardOpenTarget) => void;
  draggable: boolean;
  perCopy: boolean;
  groupDir: "asc" | "desc";
}) {
  return (
    <div className="flex flex-col gap-3">
      {copyRowGroups(
        groups,
        (cards) =>
          listRowCopies(sortDeckOverviewList(cards, sortBy, sortDir, sortContext), perCopy),
        {
          splitByCopy: perCopy && groupBy === "ownership",
          dir: groupDir,
          getEntry: sortContext.getEntry,
        },
      ).map(({ group, count, rows }) => (
        <div key={group.key} className="flex flex-col gap-0.5">
          <DeckCardGroupHeader group={group} groupBy={groupBy} count={count} className="px-2" />
          {rows.map(({ card, copyIndex }) => (
            <ListRow
              key={`${deckCardKey(card)}-${copyIndex ?? "all"}`}
              card={card}
              copyIndex={copyIndex}
              entry={sortContext.getEntry(card)}
              rarityLabels={rarityLabels}
              domainLabels={domainLabels}
              domainColors={domainColors}
              showOwnership={showOwnership}
              reserved={reserved}
              borrowedLenders={borrowedLenders}
              fmtPrice={fmtPrice}
              resolveRowPrinting={resolveRowPrinting}
              violationMessage={cardViolations.get(card.cardId)}
              dimmed={isDimmed(card)}
              onHoverCard={onHoverCard}
              onCardClick={onCardClick}
              draggable={draggable}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

interface DeckListRowProps {
  card: DeckBuilderCard;
  copyIndex?: number;
  entry: CardOwnership | undefined;
  rarityLabels: LabelMap;
  domainLabels: LabelMap;
  domainColors: Record<string, string>;
  showOwnership: boolean;
  reserved: ReservedCells;
  borrowedLenders?: Record<string, BorrowedLender[]>;
  fmtPrice: (cents: number) => string;
  resolveRowPrinting: (
    card: DeckBuilderCard,
    entry: CardOwnership | undefined,
    copyIndex?: number,
  ) => RowPrinting;
  violationMessage?: string;
  planTag?: string;
  dimmed?: boolean;
  onHoverCard?: HoverHandler;
  onCardClick?: (card: CardOpenTarget) => void;
}

/**
 * The dnd hook lives in only one branch, so it never runs on the share page
 * (hooks can't be conditional; components can).
 */
function ListRow({ draggable, ...props }: DeckListRowProps & { draggable: boolean }) {
  if (draggable) {
    return <DraggableDeckListRow {...props} />;
  }
  return <DeckCardListRow {...props} />;
}

/**
 * The payload is byte-for-byte the grid thumbnail's `DeckCardDragData`, so
 * every existing drop handler treats a list drag exactly like a grid drag.
 */
export function DraggableDeckListRow(props: DeckListRowProps) {
  const { card, copyIndex } = props;
  const dragData: DeckCardDragData = {
    type: "deck-card",
    cardId: card.cardId,
    cardName: legendDisplayName({ name: card.cardName, types: card.cardTypes, tags: card.tags }),
    fromZone: card.zone,
    quantity: card.quantity,
    preferredPrintingId: card.preferredPrintingId,
  };
  // Destructured before use: member access on the hook's return object during
  // render makes the React Compiler bail.
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `overview-list-${card.cardId}-${card.zone}-${card.preferredPrintingId ?? "default"}-${copyIndex ?? "all"}`,
    data: dragData,
  });

  return (
    <DeckCardListRow
      {...props}
      dragRef={setNodeRef}
      dragProps={{ ...listeners }}
      isDragging={isDragging}
    />
  );
}

/** Hook-free so tests can render it on its own. */
export function DeckCardListRow({
  card,
  copyIndex,
  entry,
  rarityLabels,
  domainLabels,
  domainColors,
  showOwnership,
  reserved,
  borrowedLenders,
  fmtPrice,
  resolveRowPrinting,
  violationMessage,
  planTag,
  dimmed,
  onHoverCard,
  onCardClick,
  dragRef,
  dragProps,
  isDragging,
}: DeckListRowProps & {
  dragRef?: (element: HTMLElement | null) => void;
  dragProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
}) {
  const displayName = legendDisplayName({
    name: card.cardName,
    types: card.cardTypes,
    tags: card.tags,
  });
  const { printing, price, hoverPrintingId } = resolveRowPrinting(card, entry, copyIndex);
  const rarity = printing?.rarity;

  return (
    <div
      ref={dragRef}
      className={cn(
        "flex items-center gap-1.5 rounded-md px-2 py-1 text-sm sm:gap-2",
        onCardClick && "hover:bg-muted/50 cursor-pointer",
        // Gate on dragProps, not dragRef: reading a `…Ref`-named value during
        // render trips the React Compiler's refs-during-render check
        // (build-failing bailout); the two props are always set together.
        dragProps && "cursor-grab active:cursor-grabbing",
        isDragging && (card.quantity === 1 || copyIndex !== undefined) && "opacity-40",
        dimmed && "opacity-30 transition-opacity",
      )}
      {...cardHoverProps(onHoverCard, card.cardId, hoverPrintingId)}
      {...rowActivateProps(
        onCardClick ? () => onCardClick(card) : undefined,
        m.decks_card_row_view_details({ card: displayName }),
      )}
      {...dragProps}
    >
      <CardMiniRow
        className="self-stretch"
        imageId={printing?.imageId}
        landscape={getOrientation(card.cardTypes) === "landscape"}
        domains={card.domains}
        domainColors={domainColors}
        rarity={rarity}
        rarityLabels={rarityLabels}
        shortCode={printing && distinctPrintingCode(printing)}
        loading="lazy"
        hideMetaOnMobile
      />

      <span className="w-6 shrink-0 text-right tabular-nums">
        {copyIndex === undefined ? card.quantity : 1}×
      </span>

      <span className="min-w-0 flex-1 truncate">
        <DeckCardPageLink cardId={card.cardId} printingId={hoverPrintingId}>
          {displayName}
        </DeckCardPageLink>
        {violationMessage && (
          <Tooltip>
            <TooltipTrigger className="ml-1.5 inline-flex align-middle">
              <AlertTriangleIcon className="text-destructive size-3.5" />
            </TooltipTrigger>
            <TooltipContent>{violationMessage}</TooltipContent>
          </Tooltip>
        )}
      </span>

      {planTag && <Badge variant="neutral">{planTag}</Badge>}

      <PowerPips
        power={card.power}
        domains={card.domains}
        colors={domainColors}
        domainLabels={domainLabels}
      />

      {card.energy !== null && <EnergyGlyph value={card.energy} />}

      {showOwnership && entry && (
        <OwnershipCell
          cardId={card.cardId}
          cardName={displayName}
          entry={entry}
          copyIndex={copyIndex}
          reserved={reserved}
          lenders={borrowedLenders?.[card.cardId] ?? []}
        />
      )}

      {reserved.price && (
        <span className="text-muted-foreground w-14 shrink-0 text-right tabular-nums">
          {price === undefined ? null : fmtPrice(price)}
        </span>
      )}
    </div>
  );
}

const COPY_STATUS_ICONS = {
  owned: CheckIcon,
  borrowed: HandHeartIcon,
  locked: LockIcon,
  proxy: CopyIcon,
  missing: XIcon,
} as const;

function CopyStatusIcon({ status }: { status: keyof typeof COPY_STATUS_ICONS }) {
  const Icon = COPY_STATUS_ICONS[status];
  return <Icon className="size-3.5" />;
}

const COPY_STATUS_LABELS = {
  owned: () => m.decks_overview_own_owned(),
  borrowed: () => m.decks_overview_own_borrowed(),
  locked: () => m.decks_overview_own_locked(),
  proxy: () => m.collections_copies_marker_proxy(),
  missing: () => m.decks_overview_own_missing(),
} as const;

function OwnershipCell({
  cardId,
  cardName,
  entry,
  copyIndex,
  reserved,
  lenders,
}: {
  cardId: string;
  cardName: string;
  entry: CardOwnership;
  copyIndex?: number;
  reserved: ReservedCells;
  lenders: readonly BorrowedLender[];
}) {
  const status = copyIndex === undefined ? undefined : copyOwnershipStatus(entry, copyIndex);
  const proxies = entry.proxies ?? 0;
  const proxyLabel =
    status === undefined && proxies > 0 ? m.decks_overview_proxy_count({ count: proxies }) : "";
  const statusLabel = status ? COPY_STATUS_LABELS[status]() : proxyLabel;
  const whereCopies = m.decks_overview_own_where_copies({ card: cardName });
  const warn = status === undefined ? entry.unowned > proxies : status === "missing";

  return (
    <Popover>
      <PopoverTrigger
        aria-label={statusLabel ? `${statusLabel}. ${whereCopies}` : whereCopies}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "focus-visible:ring-ring hover:bg-muted flex shrink-0 cursor-pointer items-center justify-end gap-1 rounded-sm px-1 tabular-nums focus-visible:ring-2 focus-visible:outline-none",
          warn ? "text-warning" : "text-muted-foreground",
        )}
      >
        {reserved.proxies && (
          <span className="text-foreground flex min-w-6 items-center justify-end gap-0.5">
            {proxyLabel && (
              <>
                <CopyIcon className="size-3" />
                {proxies}
              </>
            )}
          </span>
        )}
        <span className={cn("flex w-8 justify-end", status === "proxy" && "text-foreground")}>
          {status ? <CopyStatusIcon status={status} /> : `${entry.owned}/${entry.needed}`}
        </span>
        {reserved.lock && (
          <span className="flex w-3 justify-end">
            {status === undefined && entry.locked > 0 && (
              <LockIcon className="text-locked size-3" />
            )}
          </span>
        )}
        {reserved.borrowed && (
          <span className="flex w-3 justify-end">
            {status === undefined && entry.borrowed > 0 && (
              <HandHeartIcon className="text-violet size-3" />
            )}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-60 p-0">
        <DeckOwnershipSummary entry={entry} lenders={lenders} />
        <OwnedCardBreakdown cardId={cardId} withProxies />
      </PopoverContent>
    </Popover>
  );
}

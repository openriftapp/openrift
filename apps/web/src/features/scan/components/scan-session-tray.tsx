import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import type { LabelMap } from "@openrift/shared/enum-label";
import { ownedTotalsByCard, sideKey } from "@openrift/shared/printing-side";
import type { CollectionResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CheckIcon,
  ChevronDownIcon,
  FolderPlusIcon,
  InboxIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useId } from "react";

import type { InlineFact } from "@/components/inline-facts";
import { InlineFacts } from "@/components/inline-facts";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Callout } from "@/components/ui/callout";
import { ChipRemoveButton } from "@/components/ui/chip-remove-button";
import { CountPill } from "@/components/ui/count-pill";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InlineCountStepper } from "@/components/ui/inline-count-stepper";
import { Pressable } from "@/components/ui/pressable";
import { useOpenCardDetail } from "@/features/cards/components/card-detail-opener";
import { CardMiniRow } from "@/features/cards/components/card-mini-row";
import { PrintingVariantLabel } from "@/features/cards/components/printing-label";
import { WishlistHeart } from "@/features/cards/components/wishlist-heart";
import { frontImageId } from "@/features/cards/lib/card-meta";
import { pricesQueryOptions } from "@/features/cards/lib/prices-queries";
import { distinctPrintingCode } from "@/features/cards/lib/printing-search-link";
import { useOwnedCountsForPrintings } from "@/features/collections/hooks/use-owned-count";
import { useWishEntries } from "@/features/groups/hooks/use-wish-entries";
import type { WishEntryFlat } from "@/features/groups/lib/wish-entry";
import { useScanTrayExpanded } from "@/features/scan/components/scan-tray-shell";
import { useScanTrayDisclosure } from "@/features/scan/hooks/use-scan-tray-disclosure";
import { cardWord } from "@/features/scan/lib/scan-card-word";
import type { UnidentifiedCard } from "@/features/scan/lib/scan-catchup";
import type { ScanSessionSummaryData } from "@/features/scan/lib/scan-session-summary";
import { computeScanSessionSummary } from "@/features/scan/lib/scan-session-summary";
import type { ScanSessionRow } from "@/features/scan/stores/scan-session-store";
import { useScanSessionStore } from "@/features/scan/stores/scan-session-store";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useEnumOrders } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import {
  compactFormatterForMarketplace,
  formatterForMarketplace,
  priceColorClass,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

interface ScanSessionTrayProps {
  printingsByCard: ReadonlyMap<string, Printing[]>;
  collections: CollectionResponse[];
  destination: CollectionResponse | null;
  destinationName: string;
  adding: boolean;
  failedCount: number;
  /** One button without a choice of collection. */
  onAddDirect?: () => void;
  compact: boolean;
  /** Leaves out what the viewer personally owns and wants. */
  forStore?: boolean;
  resumed: boolean;
  notice?: ReactNode;
  onAddOne: (row: ScanSessionRow) => void;
  onRemoveOne: (row: ScanSessionRow) => void;
  onChangePrinting: (row: ScanSessionRow) => void;
  onClear: () => void;
  onAddAll: (collectionId: string) => void;
  unidentified?: UnidentifiedCard[];
  onIdentifyMissed?: (id: string) => void;
  onDismissMissed?: (id: string) => void;
}

export function ScanSessionTray({
  printingsByCard,
  collections,
  destination,
  destinationName,
  adding,
  failedCount,
  onAddDirect,
  compact,
  forStore = false,
  resumed,
  notice,
  onAddOne,
  onRemoveOne,
  onChangePrinting,
  onClear,
  onAddAll,
  unidentified = [],
  onIdentifyMissed,
  onDismissMissed,
}: ScanSessionTrayProps) {
  const rows = useScanSessionStore((state) => state.rows);
  const scans = useScanSessionStore((state) => state.scans);
  // Read once here, not per row: the hook rebuilds every enum's label map on
  // each call, and the camera pipeline wants that CPU.
  const { labels } = useEnumOrders();
  const domainColors = useDomainColors();
  const newestFirst = [...rows.values()].toReversed();
  // Also the order the detail overlay's prev/next steps through.
  const sequence = newestFirst.map((row) => row.printing.printingId);
  const detailSequence = newestFirst.map((row) => sideKey(row.printing));
  const { openId, toggle } = useScanTrayDisclosure(sequence, scans);

  // Streams in without suspending: a price fetch must never blank the camera page.
  const hydrated = useHydrated();
  const marketplace = useDisplayStore((state) => state.marketplaceOrder[0]);
  const { data: prices } = useQuery(pricesQueryOptions);
  const wish = useWishEntries(!forStore);
  const cardPrintings = newestFirst.flatMap(
    (row) => printingsByCard.get(row.printing.cardId) ?? [row.printing],
  );
  const { data: owned } = useOwnedCountsForPrintings(
    cardPrintings.map((printing) => printing.printingId),
    hydrated && !forStore,
  );
  const ownedByCard = owned ? ownedTotalsByCard(cardPrintings, owned.allTotals) : null;
  const formatValue = formatterForMarketplace(marketplace);
  const formatRowValue = compactFormatterForMarketplace(marketplace);
  const summary = computeScanSessionSummary(newestFirst, {
    priceOf: (printingId) => prices?.get(printingId, marketplace),
    isWished: (printing) => wish.entriesForCopy(printing).length > 0,
    ownedOfCard: ownedByCard ? (cardId) => ownedByCard.get(cardId) ?? 0 : null,
  });

  // Only the peeking drawer is short on room. Dragged open it gets the same
  // layout as the desktop panel.
  const expanded = useScanTrayExpanded();
  const peek = compact && !expanded;

  let headPrefix: string | null = m.scan_tray_head_scanned_session();
  if (peek) {
    headPrefix = null;
  } else if (resumed) {
    headPrefix = m.scan_tray_head_scanned_earlier();
  }

  const footer = (
    <TrayFooter
      collections={collections}
      destination={destination}
      destinationName={destinationName}
      forStore={forStore}
      count={summary.cards}
      adding={adding}
      failedCount={failedCount}
      compact={peek}
      onAddAll={onAddAll}
      onAddDirect={onAddDirect}
    />
  );

  if (rows.size === 0) {
    return (
      <div className="flex min-h-0 flex-auto flex-col gap-2">
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain pt-1">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{m.scan_tray_empty_title()}</EmptyTitle>
              <EmptyDescription>{m.scan_tray_empty_description()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
          <UnidentifiedList
            cards={unidentified}
            onIdentify={onIdentifyMissed}
            onDismiss={onDismissMissed}
          />
        </div>
        {footer}
      </div>
    );
  }

  const renderRow = (row: ScanSessionRow) => (
    <TrayRow
      key={row.printing.printingId}
      row={row}
      sequence={detailSequence}
      siblings={printingsByCard.get(row.printing.cardId)}
      rarityLabels={labels.rarities}
      domainColors={domainColors}
      open={openId === row.printing.printingId}
      onToggle={toggle}
      onAddOne={onAddOne}
      onRemoveOne={onRemoveOne}
      onChangePrinting={onChangePrinting}
      price={prices?.get(row.printing.printingId, marketplace)}
      formatValue={formatRowValue}
      wishEntries={wish.entriesForCopy(row.printing)}
      owned={ownedByCard ? (ownedByCard.get(row.printing.cardId) ?? 0) : null}
    />
  );

  const head = (
    <div className="flex items-baseline gap-2 pt-1">
      <SummaryHead
        summary={summary}
        formatValue={prices ? formatValue : null}
        prefix={headPrefix}
        showNew={peek}
      />
      <Button variant="link-muted" size="sm" className="ml-auto shrink-0" onClick={onClear}>
        {m.scan_tray_clear()}
      </Button>
    </div>
  );

  const facts = (
    <SummaryFacts summary={summary} formatValue={prices ? formatValue : null} showNew={!peek} />
  );

  const alerts = (
    <>
      {notice}
      {failedCount > 0 && (
        <Callout className="border-warning mb-2 p-3">
          <p className="flex items-center gap-2">
            <TriangleAlertIcon className="text-warning size-4 shrink-0" />
            {m.scan_tray_failed({ count: failedCount, cards: cardWord(failedCount) })}
          </p>
        </Callout>
      )}
      <UnidentifiedList
        cards={unidentified}
        onIdentify={onIdentifyMissed}
        onDismiss={onDismissMissed}
      />
    </>
  );

  // The peek shows only the top of the sheet, so the footer sits above the
  // older rows instead of at the sheet's bottom.
  if (peek) {
    const [newest, ...older] = newestFirst;
    return (
      <div className="flex min-h-0 flex-auto flex-col gap-2">
        {head}
        <ul className="-mx-2 flex flex-col">{newest && renderRow(newest)}</ul>
        {footer}
        <div className="-mx-2 min-h-0 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-2 [&:has(>*)]:pt-4">
          {facts}
          {alerts}
          {older.length > 0 && (
            <ul className="-mx-2 flex flex-col">{older.map((row) => renderRow(row))}</ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-auto flex-col gap-2">
      <div className="flex shrink-0 flex-col gap-0.5">
        {head}
        {facts}
      </div>

      <div className="-mx-2 min-h-0 flex-auto overflow-x-hidden overflow-y-auto overscroll-contain px-2">
        {alerts}
        <ul className="-mx-2 flex flex-col">{newestFirst.map((row) => renderRow(row))}</ul>
      </div>

      {footer}
    </div>
  );
}

interface TrayFooterProps {
  collections: CollectionResponse[];
  destination: CollectionResponse | null;
  destinationName: string;
  count: number;
  adding: boolean;
  failedCount: number;
  compact: boolean;
  forStore: boolean;
  onAddAll: (collectionId: string) => void;
  /** One button without a choice of collection. */
  onAddDirect?: () => void;
}

function TrayFooter({
  collections,
  destination,
  destinationName,
  count,
  adding,
  failedCount,
  compact,
  forStore,
  onAddAll,
  onAddDirect,
}: TrayFooterProps) {
  const cards = cardWord(count);
  let label = m.scan_tray_add_count({ count, cards, destination: destinationName });
  if (count === 0) {
    label = m.scan_tray_add_empty({ destination: destinationName });
  } else if (adding) {
    label = m.scan_tray_adding({ count, cards });
  } else if (failedCount > 0) {
    label = m.scan_tray_retry_add({ count, cards });
  }
  const disabled = adding || count === 0 || destination === null;
  const note = !compact && (
    <p className="text-muted-foreground text-sm">
      {forStore ? m.stores_scan_local_note() : m.scan_tray_local_note()}
    </p>
  );

  if (onAddDirect) {
    return (
      <div className={cn("flex shrink-0 flex-col gap-2 pt-2", !compact && "mt-auto")}>
        <Button
          variant={count === 0 ? "outline" : "default"}
          className="w-full min-w-0"
          disabled={count === 0}
          onClick={onAddDirect}
        >
          <FolderPlusIcon />
          <span className="truncate">{label}</span>
        </Button>
        {note}
      </div>
    );
  }

  return (
    <div className={cn("flex shrink-0 flex-col gap-2 pt-2", !compact && "mt-auto")}>
      <ButtonGroup className="w-full">
        <Button
          variant={count === 0 ? "outline" : "default"}
          className="min-w-0 flex-1"
          disabled={disabled}
          onClick={() => destination && onAddAll(destination.id)}
        >
          <FolderPlusIcon />
          <span className="truncate">{label}</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant={count === 0 ? "outline" : "default"}
                size="icon"
                disabled={disabled}
                aria-label={m.scan_tray_pick_collection()}
              />
            }
          >
            <ChevronDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{m.scan_tray_add_to_label({ count, cards })}</DropdownMenuLabel>
              {collections.map((collection) => (
                <DropdownMenuItem key={collection.id} onClick={() => onAddAll(collection.id)}>
                  {collection.isInbox && <InboxIcon className="size-4" />}
                  <span className="truncate">{collection.name}</span>
                  {collection.id === destination?.id && <CheckIcon className="ml-auto size-4" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>
      {note}
    </div>
  );
}

interface TrayRowProps {
  row: ScanSessionRow;
  sequence: string[];
  siblings?: Printing[];
  rarityLabels: LabelMap;
  domainColors: Record<string, string>;
  open: boolean;
  onToggle: (printingId: string) => void;
  onAddOne: (row: ScanSessionRow) => void;
  onRemoveOne: (row: ScanSessionRow) => void;
  onChangePrinting: (row: ScanSessionRow) => void;
  price?: number;
  formatValue: (value?: number | null) => string;
  wishEntries: WishEntryFlat[];
  owned: number | null;
}

function TrayRow({
  row,
  sequence,
  siblings,
  rarityLabels,
  domainColors,
  open,
  onToggle,
  onAddOne,
  onRemoveOne,
  onChangePrinting,
  price,
  formatValue,
  wishEntries,
  owned,
}: TrayRowProps) {
  const actionsId = useId();
  const openCardDetail = useOpenCardDetail();
  const printing = row.printing;
  const name = legendDisplayName(printing.card);
  const isFoil = printing.finish !== WellKnown.finish.NORMAL;
  const count = row.count;

  return (
    <li className={cn("relative rounded-md px-2 py-2", open && "bg-muted/50")}>
      {/* Nested buttons are invalid. */}
      <Pressable
        className="absolute inset-0 rounded-md"
        aria-expanded={open}
        // The panel is unmounted when closed, so its id does not exist yet.
        aria-controls={open ? actionsId : undefined}
        aria-label={m.scan_tray_row_show_actions({ name })}
        onClick={() => onToggle(printing.printingId)}
      />
      <div className="pointer-events-none relative flex w-full items-center gap-2">
        <CardMiniRow
          className="self-stretch"
          imageId={frontImageId(printing)}
          landscape={getOrientation(printing.card.types) === "landscape"}
          domains={printing.card.domains}
          domainColors={domainColors}
          rarity={printing.rarity}
          rarityLabels={rarityLabels}
          shortCode={distinctPrintingCode(printing)}
          foil={isFoil}
          artClassName="h-10"
          hideMetaOnMobile
        />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <span className="flex w-full items-center gap-2">
            <span className="truncate font-medium">{name}</span>
            {count > 1 && <CountPill className="shrink-0">×{count}</CountPill>}
          </span>
          <span className="text-muted-foreground flex w-full min-w-0 items-center gap-1.5 text-sm">
            <span className="shrink-0 font-mono sm:hidden">{distinctPrintingCode(printing)}</span>
            <Button
              variant="outline"
              size="xs"
              className="pointer-events-auto min-w-0 shrink"
              onClick={() => onChangePrinting(row)}
              aria-label={m.scan_tray_row_change_printing({ name })}
            >
              <span className="truncate">
                <PrintingVariantLabel
                  printing={printing}
                  siblings={siblings}
                  className="flex-nowrap"
                />
              </span>
              <ChevronDownIcon />
            </Button>
          </span>
        </span>
        <span className="pointer-events-auto">
          <WishlistHeart entries={wishEntries} align="end" />
        </span>
        {owned === 0 && (
          <span className="text-success shrink-0 text-sm" title={m.scan_tray_row_new_title()}>
            {m.scan_tray_row_new()}
          </span>
        )}
        {owned !== null && owned > 0 && (
          <span
            className="text-muted-foreground shrink-0 text-sm tabular-nums"
            title={m.scan_tray_row_owned_title()}
          >
            {m.scan_tray_row_owned({ count: owned })}
          </span>
        )}
        {price !== undefined && (
          <span className={cn("shrink-0 text-sm tabular-nums", priceColorClass(price))}>
            {formatValue(price)}
          </span>
        )}
      </div>
      {open && (
        <div id={actionsId} className="relative mt-2 flex flex-wrap items-center gap-2">
          {/* Opens over the page: leaving for the card page would end a running
              camera session. Falls back to the card page if there's no provider. */}
          {openCardDetail ? (
            <Button
              variant="outline"
              onClick={() => openCardDetail({ printingId: sideKey(printing), sequence })}
              aria-label={m.scan_tray_row_details_label({ name })}
            >
              <InfoIcon />
              {m.scan_tray_row_details()}
            </Button>
          ) : (
            <Button
              variant="outline"
              render={
                <Link
                  to="/cards/$cardSlug/{-$printingSlug}"
                  params={{ cardSlug: printing.card.slug }}
                />
              }
              aria-label={m.scan_tray_row_card_page_label({ name })}
            >
              <InfoIcon />
              {m.scan_tray_row_details()}
            </Button>
          )}
          <InlineCountStepper
            size="default"
            variant="outline"
            className="ml-auto gap-2"
            count={count}
            decrementLabel={m.scan_tray_row_remove_one({ name })}
            incrementLabel={m.scan_tray_row_add_another({ name })}
            onDecrement={() => onRemoveOne(row)}
            onIncrement={() => onAddOne(row)}
          />
        </div>
      )}
    </li>
  );
}

function SummaryHead({
  summary,
  formatValue,
  prefix,
  showNew,
}: {
  summary: ScanSessionSummaryData;
  formatValue: ((value?: number | null) => string) | null;
  prefix: string | null;
  showNew: boolean;
}) {
  const facts: InlineFact[] = [];
  if (prefix !== null) {
    facts.push({ key: "prefix", node: <span className="font-medium">{prefix}</span> });
  }
  facts.push({
    key: "cards",
    node: (
      <span className="font-medium tabular-nums">
        {summary.cards} {cardWord(summary.cards)}
      </span>
    ),
  });
  if (formatValue !== null) {
    facts.push({
      key: "value",
      node: <span className="font-medium tabular-nums">{formatValue(summary.totalValue)}</span>,
    });
  }
  if (showNew && summary.newCards !== null && summary.newCards > 0) {
    facts.push({
      key: "new",
      node: (
        <span className="text-success tabular-nums" title={m.scan_tray_new_title()}>
          {m.scan_tray_new_count({ count: summary.newCards })}
        </span>
      ),
    });
  }
  return <InlineFacts items={facts} className="min-w-0 text-sm" />;
}

function SummaryFacts({
  summary,
  formatValue,
  showNew,
}: {
  summary: ScanSessionSummaryData;
  formatValue: ((value?: number | null) => string) | null;
  showNew: boolean;
}) {
  const facts: InlineFact[] = [];
  if (showNew && summary.newCards !== null && summary.newCards > 0) {
    facts.push({
      key: "new",
      node: (
        <span className="text-success tabular-nums" title={m.scan_tray_new_title()}>
          {m.scan_tray_new_count({ count: summary.newCards })}
        </span>
      ),
    });
  }
  if (summary.wishedCards > 0) {
    facts.push({
      key: "wished",
      node: (
        <span className="text-destructive tabular-nums" title={m.scan_tray_wished_title()}>
          {m.scan_tray_wished_count({ count: summary.wishedCards })}
        </span>
      ),
    });
  }
  if (formatValue !== null && summary.unpricedCards > 0) {
    facts.push({
      key: "unpriced",
      node: (
        <span className="text-muted-foreground text-xs">
          {m.scan_tray_unpriced({ count: summary.unpricedCards })}
        </span>
      ),
    });
  }
  return <InlineFacts items={facts} className="text-sm" />;
}

function UnidentifiedList({
  cards,
  onIdentify,
  onDismiss,
}: {
  cards: UnidentifiedCard[];
  onIdentify?: (id: string) => void;
  onDismiss?: (id: string) => void;
}) {
  if (cards.length === 0) {
    return null;
  }
  return (
    <ul className="mb-2 flex flex-col gap-2">
      {cards.map((card) => (
        <li key={card.id} className="flex items-center gap-3">
          <span className="bg-muted rounded-card block h-14 w-10 shrink-0 overflow-hidden">
            {card.thumbnail !== null && (
              <img src={card.thumbnail} alt="" className="h-full w-full object-cover" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{m.scan_tray_unidentified_title()}</span>
            <span className="text-muted-foreground block text-sm">
              {m.scan_tray_unidentified_description()}
            </span>
          </span>
          <Button size="sm" onClick={() => onIdentify?.(card.id)}>
            {m.scan_tray_unidentified_identify()}
          </Button>
          <ChipRemoveButton
            aria-label={m.scan_tray_unidentified_dismiss()}
            onClick={() => onDismiss?.(card.id)}
          />
        </li>
      ))}
    </ul>
  );
}

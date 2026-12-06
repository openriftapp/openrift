import { cardBansFor, standardSetLegality } from "@openrift/shared/format-legality";
import type { CardBan, Printing } from "@openrift/shared/types/catalog";
import { ChevronLeftIcon, ChevronRightIcon, PanelRightIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { setLegalityText } from "@/features/cards/lib/set-legality-text";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useViewerLegality } from "@/hooks/use-viewer-legality";
import { getDomainTintStyle } from "@/lib/domain";
import { formatPublicCode } from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

import { CardDetailArt } from "./card-detail-art";
import { CardDetailHeading } from "./card-detail-heading";
import { CardDetailLinks, CardPageButton } from "./card-detail-links";
import { CardDetailPairedSide } from "./card-detail-paired-side";
import { CardDetailPrintingList } from "./card-detail-printing-list";
import { CardDetailStats } from "./card-detail-stats";
import { CardDetailText } from "./card-detail-text";
import { CardArtPrice, CardCredits, CardFooter } from "./card-footer";
import { CardHoldingsSection } from "./card-holdings-section";
import { PrintingNotesSection } from "./printing-notes-section";

/**
 * Which arrangement the detail renders in. `pane` is the single-column stack
 * used by the docked side pane, the mobile drawer and the standalone card
 * page. `modal` is the two-column arrangement the desktop dialog uses, which
 * collapses back to one column when the dialog itself is narrow.
 */
type CardDetailLayout = "pane" | "modal";

interface CardDetailProps {
  printing: Printing;
  onClose?: () => void;
  showImages?: boolean;
  onPrevCard?: () => void;
  onNextCard?: () => void;
  onTagClick?: (tag: string) => void;
  onKeywordClick?: (keyword: string) => void;
  printings?: Printing[];
  onSelectPrinting?: (printing: Printing) => void;
  layout?: CardDetailLayout;
  showPrices?: boolean;
  /** Scopes the printing picker's owned counts to one collection. */
  collectionId?: string;
  actions?: ReactNode;
  deckBuilding?: CardDetailDeckBuilding;
  navLabel?: string;
  onDock?: () => void;
}

export interface CardDetailDeckBuilding {
  header: ReactNode;
  rowEnd: (printing: Printing) => ReactNode;
  rowNote: (printing: Printing) => ReactNode;
  holdsCopies: (printing: Printing) => boolean;
  copies: ReactNode;
  hiddenAreOtherLanguages?: boolean;
}

function BanAlert({ bans, upcoming }: { bans: CardBan[]; upcoming: boolean }) {
  return (
    <Alert variant={upcoming ? "warning" : "destructive"} className="space-y-1.5">
      {bans.map((ban) => (
        <div key={ban.formatId}>
          <AlertTitle>
            {upcoming
              ? m.card_detail_ban_upcoming_title({ format: ban.formatName, date: ban.bannedAt })
              : m.card_detail_ban_title({ format: ban.formatName, date: ban.bannedAt })}
          </AlertTitle>
          {ban.reason && <AlertDescription className="mt-0.5">{ban.reason}</AlertDescription>}
        </div>
      ))}
    </Alert>
  );
}

function SetLegalityAlert({ text }: { text: string }) {
  return (
    <Alert variant="warning">
      <AlertTitle>{text}</AlertTitle>
    </Alert>
  );
}

/**
 * The full card detail, rendered in one of two arrangements. Both are composed
 * from the same parts so a field added to one is never missing from the other.
 */
export function CardDetail({
  printing,
  onClose,
  showImages,
  onPrevCard,
  onNextCard,
  onTagClick,
  onKeywordClick,
  printings,
  onSelectPrinting,
  layout = "pane",
  showPrices = true,
  collectionId,
  actions,
  deckBuilding,
  navLabel,
  onDock,
}: CardDetailProps) {
  const { card } = printing;
  const domainColors = useDomainColors();
  const setNumber = formatPublicCode(printing);
  const legality = useViewerLegality();
  const viewerBans = cardBansFor(card, legality);
  const setStatusText = setLegalityText(standardSetLegality(card, legality));
  const hasBans = viewerBans.bans.length > 0;
  const hasUpcomingBans = viewerBans.upcomingBans.length > 0;
  const legalityAlerts = (
    <>
      {hasBans && <BanAlert bans={viewerBans.bans} upcoming={false} />}
      {setStatusText && <SetLegalityAlert text={setStatusText} />}
      {hasUpcomingBans && <BanAlert bans={viewerBans.upcomingBans} upcoming />}
    </>
  );
  const hasPicker =
    printings !== undefined && printings.length > 0 && onSelectPrinting !== undefined;
  const hasNav = onPrevCard !== undefined || onNextCard !== undefined;

  const notes = <PrintingNotesSection printing={printing} />;
  const holdings = <CardHoldingsSection printing={printing} printings={printings} />;
  const footer = deckBuilding ? null : <CardFooter printing={printing} showPrices={showPrices} />;
  const picker = hasPicker ? (
    <CardDetailPrintingList
      current={printing}
      printings={printings}
      onSelect={onSelectPrinting}
      collectionId={collectionId}
      showImages={showImages}
      rowEnd={deckBuilding?.rowEnd}
      rowNote={deckBuilding?.rowNote}
      keepListed={deckBuilding?.holdsCopies}
      hiddenAreOtherLanguages={deckBuilding?.hiddenAreOtherLanguages}
    />
  ) : null;
  const text = <CardDetailText printing={printing} onKeywordClick={onKeywordClick} />;
  const cardArt =
    deckBuilding && showPrices ? (
      <div className="@container relative">
        <CardDetailArt printing={printing} showImages={showImages} frame="native" />
        <CardArtPrice printing={printing} />
      </div>
    ) : (
      <CardDetailArt printing={printing} showImages={showImages} frame="native" />
    );
  const art =
    printing.pairedSide && onSelectPrinting ? (
      <CardDetailPairedSide
        printing={printing}
        pairedSide={printing.pairedSide}
        showImages={showImages}
        onSelect={onSelectPrinting}
      >
        {cardArt}
      </CardDetailPairedSide>
    ) : (
      cardArt
    );

  if (layout === "modal") {
    return (
      // No domain tint here: the dialog itself carries it, reaching the popup's rounded edges.
      <div className="@container flex flex-col gap-4">
        {/* pr-8 keeps the header clear of the dialog's own close button. */}
        <div className="flex items-start gap-4 pr-8">
          <div className="min-w-0 flex-1">
            <CardDetailHeading printing={printing} setNumber={setNumber} onTagClick={onTagClick} />
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <CardPageButton card={card} printing={printing} />
            {onDock && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon-sm"
                      onClick={onDock}
                      aria-label={m.cards_detail_dock_action()}
                    />
                  }
                >
                  <PanelRightIcon className="size-4" />
                </TooltipTrigger>
                <TooltipContent>{m.cards_detail_dock_action()}</TooltipContent>
              </Tooltip>
            )}
            {hasNav && (
              <>
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={onPrevCard}
                  disabled={!onPrevCard}
                  aria-label={m.card_detail_prev_card()}
                >
                  <ChevronLeftIcon className="size-4" />
                </Button>
                {navLabel && (
                  <span className="text-muted-foreground text-sm tabular-nums">{navLabel}</span>
                )}
                <Button
                  variant="outline"
                  size="icon-sm"
                  onClick={onNextCard}
                  disabled={!onNextCard}
                  aria-label={m.card_detail_next_card()}
                >
                  <ChevronRightIcon className="size-4" />
                </Button>
              </>
            )}
          </div>
        </div>

        <div
          className={cn(
            "grid gap-5 @2xl:grid-cols-[340px_minmax(0,1fr)]",
            deckBuilding &&
              "@[110rem]:grid-cols-[340px_repeat(3,minmax(0,1fr))] @[110rem]:grid-rows-[auto_1fr] @[110rem]:items-start",
          )}
        >
          <div className={cn("space-y-3", deckBuilding && "@[110rem]:contents")}>
            <div className="space-y-3 @[110rem]:col-start-1 @[110rem]:row-span-2 @[110rem]:row-start-1">
              {actions}
              {art}
            </div>
            <div
              className={cn(
                "space-y-3",
                deckBuilding &&
                  "@[110rem]:col-start-2 @[110rem]:row-span-2 @[110rem]:row-start-1 @[110rem]:mt-0",
              )}
            >
              {deckBuilding && (
                <div className="space-y-1">
                  <CardCredits printing={printing} />
                </div>
              )}
              {legalityAlerts}
              <CardDetailStats printing={printing} align="start" />
              {text}
              {notes}
              {holdings}
            </div>
          </div>

          {deckBuilding ? (
            <div className="grid min-w-0 content-start gap-4 @6xl:grid-cols-2 @6xl:items-start @6xl:gap-6 @[110rem]:contents">
              <div className="min-w-0 empty:hidden @6xl:col-span-2 @[110rem]:col-start-3 @[110rem]:row-start-1">
                {deckBuilding.header}
              </div>
              <div className="min-w-0 space-y-4 @[110rem]:col-start-3 @[110rem]:row-start-2">
                {picker}
              </div>
              <div className="min-w-0 space-y-4 @[110rem]:col-start-4 @[110rem]:row-start-2">
                {deckBuilding.copies}
                {footer}
              </div>
            </div>
          ) : (
            <div className="min-w-0 space-y-4">
              {picker}
              {footer}
            </div>
          )}
        </div>

        <div className="mt-4">
          <CardDetailLinks card={card} printing={printing} hideCardPage />
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "bg-background overflow-y-auto rounded-lg md:px-3",
        onClose && "md:overflow-visible",
      )}
      style={getDomainTintStyle(card.domains, domainColors)}
    >
      {onClose && (
        <div
          className="bg-background/80 sticky top-0 z-10 px-4 pt-3 pb-4 backdrop-blur-lg md:hidden"
          style={getDomainTintStyle(card.domains, domainColors)}
        >
          {/* showSwipeHandle stays false: this replaces the drawer's built-in handle. */}
          <div className="bg-muted mx-auto mb-3 h-1 w-[100px] rounded-full" />
          <div className="relative">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label={m.card_detail_close()}
              className="absolute top-0 right-0"
            >
              <XIcon className="size-4" />
            </Button>
            <CardDetailHeading
              printing={printing}
              setNumber={setNumber}
              onTagClick={onTagClick}
              truncate
              titleClassName="pr-8"
            />
          </div>
        </div>
      )}

      <div
        className={cn(
          "relative hidden md:block md:pt-4 md:pb-4",
          onClose && "bg-background sticky top-0 z-10 md:-mx-3 md:px-3",
        )}
        style={onClose ? getDomainTintStyle(card.domains, domainColors) : undefined}
      >
        {onClose && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label={m.card_detail_close()}
            className="absolute top-4 right-3"
          >
            <XIcon className="size-4" />
          </Button>
        )}
        <CardDetailHeading
          printing={printing}
          setNumber={setNumber}
          onTagClick={onTagClick}
          titleClassName={onClose ? "pr-8" : undefined}
        />
      </div>

      <div className={cn("space-y-4 p-4 md:p-0 md:pb-4", onClose && "md:pt-2")}>
        {legalityAlerts}

        {actions}

        {deckBuilding?.header}

        {deckBuilding && picker}

        {art}
        {deckBuilding && (
          <div className="space-y-1">
            <CardCredits printing={printing} />
          </div>
        )}

        <div
          className={cn(
            "flex items-start gap-2",
            hasNav ? "md:has-[>:empty]:hidden" : "has-[>:empty]:hidden",
          )}
        >
          {hasNav && (
            <Button
              variant="outline"
              size="icon"
              onClick={onPrevCard}
              disabled={!onPrevCard}
              aria-label={m.card_detail_prev_card()}
              className="md:hidden"
            >
              <ChevronLeftIcon className="size-4" />
            </Button>
          )}
          <CardDetailStats printing={printing} />
          {hasNav && (
            <Button
              variant="outline"
              size="icon"
              onClick={onNextCard}
              disabled={!onNextCard}
              aria-label={m.card_detail_next_card()}
              className="md:hidden"
            >
              <ChevronRightIcon className="size-4" />
            </Button>
          )}
        </div>

        {text}

        {deckBuilding?.copies}

        {notes}

        {holdings}

        {footer}

        {!deckBuilding && picker}

        {onClose && <CardDetailLinks card={card} printing={printing} />}
      </div>
    </div>
  );
}

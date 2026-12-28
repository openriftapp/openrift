import { legendDisplayName } from "@openrift/shared/card-name";
import { deckCardCount } from "@openrift/shared/deck-rules";
import { isZoneShown, requiredZoneProgress } from "@openrift/shared/deck-zones";
import { imageUrl } from "@openrift/shared/image-url";
import type { DeckFormat, DeckZone } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";
import { LayoutDashboardIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { Pressable } from "@/components/ui/pressable";
import { usePreferredPrinting } from "@/features/cards/hooks/use-preferred-printing";
import { CARD_BORDER_RADIUS } from "@/features/cards/lib/card-grid-constants";
import type { HoverHandler } from "@/features/cards/lib/card-row-interactions";
import { DeckDomainBar } from "@/features/decks/components/deck-domain-bar";
import { DeckStatsPanel } from "@/features/decks/components/deck-stats-panel";
import { DeckZoneSection } from "@/features/decks/components/deck-zone-section";
import { useDeckCards, useDeckViolations } from "@/features/decks/hooks/use-deck-builder";
import { useDeckStats } from "@/features/decks/hooks/use-deck-stats";
import { useDeckDetail } from "@/features/decks/hooks/use-decks";
import { useDeckProxyCoverage } from "@/features/decks/hooks/use-proxy-copies-by-card";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { useDeckBuilderUiStore } from "@/features/decks/stores/deck-builder-ui-store";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useZoneOrder } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { useShiftHeld } from "@/hooks/use-shift-held";
import type { CardViewerItem } from "@/lib/card-viewer-types";
import { deckGlowStyle } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

/**
 * With `onOverviewClick` this doubles as the way back to the overview, which
 * is why the Overview button below can hide once the overview is showing.
 */
function PanelIdentityHeader({
  name,
  format,
  cards,
  violationCount,
  onOverviewClick,
}: {
  name: string;
  format: DeckFormat;
  cards: DeckBuilderCard[];
  violationCount: number;
  onOverviewClick?: () => void;
}) {
  const domainColors = useDomainColors();
  const stats = useDeckStats(cards);
  const { getPreferredFrontImage } = usePreferredPrinting();
  const legend = cards.find((card) => card.zone === WellKnown.deckZone.LEGEND);
  const champion = cards.find((card) => card.zone === WellKnown.deckZone.CHAMPION);
  const legendDomains = legend?.domains ?? [];
  const { progress, total } = requiredZoneProgress(cards, format);
  const isFreeform = format === WellKnown.deckFormat.FREEFORM;
  const isComplete = !isFreeform && progress === total && violationCount === 0;

  const legendImage = legend
    ? getPreferredFrontImage(legend.cardId, legend.preferredPrintingId)
    : undefined;
  const championImage = champion
    ? getPreferredFrontImage(champion.cardId, champion.preferredPrintingId)
    : undefined;

  const legendPlaceholder = (
    <div
      aria-hidden="true"
      style={{ borderRadius: CARD_BORDER_RADIUS }}
      className="aspect-card border-muted-foreground/25 absolute top-1/2 left-0 h-11 -translate-y-1/2 -rotate-7 border border-dashed"
    />
  );
  const championPlaceholder = (
    <div
      aria-hidden="true"
      style={{ borderRadius: CARD_BORDER_RADIUS }}
      className="aspect-card border-muted-foreground/25 absolute top-1/2 right-0 h-11 -translate-y-1/2 rotate-7 border border-dashed"
    />
  );
  const body = (
    <>
      <div className="absolute inset-0" style={deckGlowStyle(legendDomains, domainColors)} />
      <div className="relative flex items-center gap-2.5 p-2.5">
        <div className="relative h-11 w-14 shrink-0">
          {legendImage ? (
            <ImgWithFallback
              fallback={legendPlaceholder}
              src={imageUrl(legendImage.imageId, "120w")}
              alt={
                legend
                  ? legendDisplayName({
                      name: legend.cardName,
                      types: legend.cardTypes,
                      tags: legend.tags,
                    })
                  : m.decks_zone_legend_alt()
              }
              style={{ borderRadius: CARD_BORDER_RADIUS }}
              className="aspect-card absolute top-1/2 left-0 h-11 -translate-y-1/2 -rotate-7 object-cover shadow-sm"
              draggable={false}
            />
          ) : (
            legendPlaceholder
          )}
          {championImage ? (
            <ImgWithFallback
              fallback={championPlaceholder}
              src={imageUrl(championImage.imageId, "120w")}
              alt={champion?.cardName ?? m.decks_zone_champion_alt()}
              style={{ borderRadius: CARD_BORDER_RADIUS }}
              className="aspect-card absolute top-1/2 right-0 h-11 -translate-y-1/2 rotate-7 object-cover shadow-sm"
              draggable={false}
            />
          ) : (
            championPlaceholder
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p
            className={cn(
              "text-xs tabular-nums",
              violationCount > 0
                ? "text-destructive"
                : isComplete
                  ? "text-success"
                  : "text-muted-foreground",
            )}
          >
            {isFreeform
              ? m.common_cards({ count: deckCardCount(cards) })
              : m.decks_editor_required_progress({ progress, total })}
          </p>
        </div>
      </div>
      {/* No tooltips: the header itself is a button, so the segments stay
          decoration. */}
      <DeckDomainBar
        distribution={stats.domainDistribution}
        interactive={false}
        className="relative h-0.5"
      />
    </>
  );

  const frame = "relative w-full gap-0 overflow-hidden p-0";

  if (!onOverviewClick) {
    return <Card className={frame}>{body}</Card>;
  }

  return (
    <Pressable
      onClick={onOverviewClick}
      aria-label={m.decks_editor_deck_overview()}
      className="block w-full"
    >
      <Card className={cn(frame, "hover:bg-muted/50 transition-colors")}>{body}</Card>
    </Pressable>
  );
}

export function DeckZonePanelHeader({
  deckId,
  onOverviewClick,
}: {
  deckId: string;
  onOverviewClick?: () => void;
}) {
  const cards = useDeckCards(deckId);
  const { data: deckDetail } = useDeckDetail(deckId);
  const violations = useDeckViolations(
    deckId,
    deckDetail.deck.format,
    deckDetail.deck.formatConfig,
  );
  return (
    <PanelIdentityHeader
      name={deckDetail.deck.name}
      format={deckDetail.deck.format}
      cards={cards}
      violationCount={violations.length}
      onOverviewClick={onOverviewClick}
    />
  );
}

interface DeckZonePanelProps {
  deckId: string;
  onZoneClick?: (zone: DeckZone) => void;
  onZoneAdd?: (zone: DeckZone) => void;
  onOverviewClick?: () => void;
  onOpenPlan?: () => void;
  onHoverCard?: HoverHandler;
  ownershipData?: DeckOwnershipData;
  hideStats?: boolean;
  hideIdentityHeader?: boolean;
  overviewShowing?: boolean;
  deckItems: CardViewerItem[];
  workbench?: boolean;
}

export function DeckZonePanel({
  deckId,
  onZoneClick,
  onZoneAdd,
  onOverviewClick,
  onOpenPlan,
  onHoverCard,
  ownershipData,
  hideStats,
  hideIdentityHeader,
  overviewShowing,
  deckItems,
  workbench,
}: DeckZonePanelProps) {
  const { zoneOrder } = useZoneOrder();
  const cards = useDeckCards(deckId);
  const { data: deckDetail } = useDeckDetail(deckId);
  const violations = useDeckViolations(
    deckId,
    deckDetail.deck.format,
    deckDetail.deck.formatConfig,
  );
  const activeZone = useDeckBuilderUiStore((state) => state.activeZone);

  const visibleZones = zoneOrder.filter((zone) => isZoneShown(zone, deckDetail.deck.format, cards));

  const shiftHeld = useShiftHeld();
  const hydrated = useHydrated();
  const { coverage: proxyCoverage } = useDeckProxyCoverage(cards, ownershipData, {
    enabled: hydrated && ownershipData !== undefined,
    homeCollectionId: deckDetail.deck.collectionId,
  });

  return (
    // gap-4 must clear the drop ring a section grows to while a card hovers over it.
    <div className="flex flex-col gap-4">
      {!hideIdentityHeader && (
        <PanelIdentityHeader
          name={deckDetail.deck.name}
          format={deckDetail.deck.format}
          cards={cards}
          violationCount={violations.length}
          onOverviewClick={onOverviewClick}
        />
      )}
      {onOverviewClick && !overviewShowing && (
        <Button
          variant="outline"
          size="sm"
          onClick={onOverviewClick}
          className="h-auto justify-start gap-2 rounded-lg px-2.5 py-2 text-left"
        >
          <LayoutDashboardIcon className="size-3.5" />
          <span>{m.decks_editor_overview()}</span>
        </Button>
      )}
      {visibleZones.map((zone) => (
        <DeckZoneSection
          key={zone}
          deckId={deckId}
          zone={zone}
          cards={cards.filter((card) => card.zone === zone)}
          ownership={ownershipData}
          proxyCoverage={proxyCoverage}
          violations={violations}
          isActive={activeZone === zone}
          shiftHeld={shiftHeld}
          onActivate={() => onZoneClick?.(zone)}
          onAdd={onZoneAdd ? () => onZoneAdd(zone) : undefined}
          onOpenPlan={onOpenPlan}
          onHoverCard={onHoverCard}
          deckItems={deckItems}
          workbench={workbench}
        />
      ))}
      {/* No ownership breakdown here: the overview's hero carries the
          owned/missing counts and its Collection lens draws the same split. */}
      {!hideStats && <DeckStatsPanel deckId={deckId} />}
    </div>
  );
}

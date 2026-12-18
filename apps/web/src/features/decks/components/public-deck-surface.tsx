import { imageUrl } from "@openrift/shared/image-url";
import type { PublicDeckDetailResponse } from "@openrift/shared/types/api/deck";
import type { DeckZone } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";
import { Suspense, useEffect, useRef, useState } from "react";

import { Pane } from "@/components/layout/panes";
import { CatalogSubsetProvider } from "@/features/cards/components/catalog-subset-provider";
import { HoveredCardPreview } from "@/features/cards/components/hovered-card-preview";
import { SelectionDetailOverlays } from "@/features/cards/components/selection-detail-overlays";
import {
  CardDetailSkeleton,
  SelectionDetailPane,
} from "@/features/cards/components/selection-detail-pane";
import { FilterSearchProvider } from "@/features/cards/hooks/use-filter-search";
import { usePreferredPrinting } from "@/features/cards/hooks/use-preferred-printing";
import type { CardOpenTarget } from "@/features/cards/lib/card-row-interactions";
import type { HoverOrigin } from "@/features/cards/lib/hover-dock";
import type { FilterSearch } from "@/features/cards/lib/search-schemas";
import { DeckMissingCardsDialog } from "@/features/decks/components/deck-missing-cards-dialog";
import { DeckOverview } from "@/features/decks/components/deck-overview";
import type { InferredZoneSlots } from "@/features/decks/components/deck-overview-zone-tile";
import { DeckOwnershipNote } from "@/features/decks/components/deck-ownership-note";
import { DeckPlanView } from "@/features/decks/components/deck-plan-view";
import { DeckPrintDialog } from "@/features/decks/components/deck-print-dialog";
import { useDeckItems } from "@/features/decks/hooks/use-deck-items";
import { useViewerDeckOwnership } from "@/features/decks/hooks/use-viewer-deck-ownership";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import { toBuilderCardFromPublic } from "@/features/decks/lib/deck-builder-card";
import { useDeckBenchSessionStore } from "@/features/decks/stores/deck-bench-session-store";
import { useDeckBuilderUiStore } from "@/features/decks/stores/deck-builder-ui-store";
import { useHeaderHeight } from "@/hooks/use-header-height";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { useMeasuredHeight } from "@/hooks/use-measured-height";
import { PAGE_WIDTH, PAGE_PADDING, cn } from "@/lib/utils";
import { useDisplayStore } from "@/stores/display-store";
import { useSelectionStore } from "@/stores/selection-store";

const EMPTY_FILTER_SEARCH: FilterSearch = {};

function thumbKey(cardId: string, preferredPrintingId: string | null): string {
  return `${cardId}|${preferredPrintingId ?? ""}`;
}

interface PublicDeckSurfaceProps {
  data: PublicDeckDetailResponse;
  isLoggedIn: boolean;
  heroByline?: React.ReactNode;
  heroHeading?: React.ReactNode;
  heroLead?: React.ReactNode;
  heroActions?: React.ReactNode;
  topBar?: React.ReactNode;
  notice?: React.ReactNode;
  footer?: React.ReactNode;
  unknownZoneCounts?: ReadonlyMap<DeckZone, number>;
  inferredZoneSlots?: ReadonlyMap<DeckZone, InferredZoneSlots>;
  hideDeckValue?: boolean;
}

/**
 * The read-only deck page shared by `/decks/share/$token` and the meta
 * archive's `/meta/decks/$token`, which differ only in the props passed here.
 */
export function PublicDeckSurface({ topBar, ...props }: PublicDeckSurfaceProps) {
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null);
  const barHeight = useMeasuredHeight(barEl);
  return (
    <FilterSearchProvider value={EMPTY_FILTER_SEARCH}>
      <CatalogSubsetProvider catalog={props.data.catalog}>
        <div className="flex min-h-0 flex-1 flex-col">
          {topBar ? <div ref={setBarEl}>{topBar}</div> : null}
          <PublicDeckContent {...props} topBarHeight={barHeight} />
        </div>
      </CatalogSubsetProvider>
    </FilterSearchProvider>
  );
}

function PublicDeckContent({
  data,
  isLoggedIn,
  heroByline,
  heroHeading,
  heroLead,
  heroActions,
  notice,
  footer,
  unknownZoneCounts,
  inferredZoneSlots,
  hideDeckValue,
  topBarHeight,
}: PublicDeckSurfaceProps & { topBarHeight: number }) {
  const marketplaceOrder = useDisplayStore((state) => state.marketplaceOrder);
  const marketplace = marketplaceOrder[0];
  const isMobile = useIsMobile();
  const hydrated = useHydrated();
  const headerHeight = useHeaderHeight();
  const showImages = useDisplayStore((state) => state.showImages);
  const detailOpen = useSelectionStore((state) => state.detailOpen);

  // Comes straight from the enriched payload, no catalog lookup, so this is SSR-safe.
  const builderCards = data.cards.map(toBuilderCardFromPublic);
  const thumbByKey = (() => {
    const map = new Map<string, string>();
    for (const card of data.cards) {
      if (card.imageId) {
        map.set(thumbKey(card.cardId, card.preferredPrintingId), imageUrl(card.imageId, "400w"));
      }
    }
    return map;
  })();
  const hoverMeta = (() => {
    const map = new Map<string, { fullUrl: string; landscape: boolean }>();
    for (const card of data.cards) {
      if (card.imageId) {
        map.set(thumbKey(card.cardId, card.preferredPrintingId), {
          fullUrl: imageUrl(card.imageId, "full"),
          landscape: card.cardTypes.includes(WellKnown.cardType.BATTLEFIELD),
        });
      }
    }
    return map;
  })();

  const ownershipData = useViewerDeckOwnership(builderCards, {
    enabled: hydrated,
    isLoggedIn,
    marketplace,
  });

  // Old links deep-link with #deck-test / #deck-plan (retired section-nav
  // anchors); map the hash to a tab once on mount.
  const setOverviewTab = useDeckBuilderUiStore((state) => state.setOverviewTab);
  useEffect(() => {
    const hash = globalThis.location?.hash;
    setOverviewTab(hash === "#deck-test" ? "test" : hash === "#deck-plan" ? "plan" : "overview");
  }, [setOverviewTab]);

  const clearBenchSession = useDeckBenchSessionStore((state) => state.clear);
  const sharedDeckId = data.deck.id;
  useEffect(() => () => clearBenchSession(sharedDeckId), [clearBenchSession, sharedDeckId]);

  const [hovered, setHovered] = useState<{
    id: string;
    preferredPrintingId: string | null;
    origin: HoverOrigin;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [missingOpen, setMissingOpen] = useState(false);
  const [proxiesOpen, setProxiesOpen] = useState(false);
  const [pendingClick, setPendingClick] = useState<CardOpenTarget | null>(null);

  const onHoverCard = (id: string | null, preferredPrintingId?: string | null) =>
    setHovered(
      id ? { id, preferredPrintingId: preferredPrintingId ?? null, origin: "main-right" } : null,
    );

  const hoveredCard = (() => {
    if (!hovered || isMobile || detailOpen) {
      return null;
    }
    const meta = hoverMeta.get(thumbKey(hovered.id, hovered.preferredPrintingId));
    if (!meta) {
      return null;
    }
    return {
      thumbnailUrl: meta.fullUrl,
      fullUrl: meta.fullUrl,
      landscape: meta.landscape,
    };
  })();

  const handleCardClick = (card: CardOpenTarget) => setPendingClick(card);

  return (
    <div
      ref={containerRef}
      className={cn(PAGE_PADDING, PAGE_WIDTH.full, "relative flex flex-col gap-4 py-4")}
    >
      <HoveredCardPreview
        hoveredCard={hoveredCard}
        origin={hovered?.origin ?? "main"}
        containerRef={containerRef}
      />

      <div
        className="@container flex items-stretch gap-6"
        style={{ "--sticky-top": `${headerHeight + topBarHeight}px` } as React.CSSProperties}
      >
        <div className="min-w-0 flex-1">
          <DeckOverview
            deck={{
              id: data.deck.id,
              name: data.deck.name,
              format: data.deck.format,
              formatConfig: data.deck.formatConfig,
              coverCardId: data.deck.coverCardId,
              coverFaceId: data.deck.coverFaceId,
              coverPosition: data.deck.coverPosition,
              links: data.deck.links,
            }}
            cards={builderCards}
            // Denormalized into the share response so anon viewers of a
            // Custom-Region deck see the same validation result as the owner.
            customTagAssignments={data.customTagAssignments}
            ownershipData={ownershipData}
            marketplace={marketplace}
            getThumbnail={(cardId, preferredPrintingId) =>
              thumbByKey.get(thumbKey(cardId, preferredPrintingId))
            }
            onHoverCard={onHoverCard}
            onViewMissing={() => setMissingOpen(true)}
            readOnly
            showSignIn={!isLoggedIn}
            description={data.deck.description ?? undefined}
            oddsConfig={data.deck.oddsConfig}
            onCardClick={handleCardClick}
            battlefieldPlan={data.plan}
            planSlot={
              data.plan ? (
                <DeckPlanView plan={data.plan} planCardMeta={data.planCardMeta} />
              ) : undefined
            }
            notice={
              <>
                {notice}
                <DeckOwnershipNote enabled={hydrated} />
              </>
            }
            unknownZoneCounts={unknownZoneCounts}
            inferredZoneSlots={inferredZoneSlots}
            hideDeckValue={hideDeckValue}
            heroByline={heroByline}
            heroHeading={heroHeading}
            heroLead={heroLead}
            heroActions={heroActions}
          />
        </div>
        {!isMobile && (
          <Suspense fallback={pendingClick ? <PublicDeckSkeletonPane /> : null}>
            {hydrated && (
              <PublicDeckDetailPaneBridge cards={builderCards} showImages={showImages} />
            )}
            {!hydrated && pendingClick && <PublicDeckSkeletonPane />}
          </Suspense>
        )}
      </div>

      {footer}

      {/* Not gated on isMobile: the overlay itself picks the drawer or the dialog. */}
      {hydrated && (
        <Suspense fallback={null}>
          <PublicDeckOverlayBridge
            cards={builderCards}
            pendingClick={pendingClick}
            onResolved={() => setPendingClick(null)}
            showImages={showImages}
          />
        </Suspense>
      )}

      {ownershipData && (
        <DeckMissingCardsDialog
          open={missingOpen}
          onOpenChange={setMissingOpen}
          missingCards={ownershipData.missingCards}
          totalMissingValue={ownershipData.missingValue}
          marketplace={marketplace}
          mode={isLoggedIn ? "missing" : "prices"}
          deckName={data.deck.name}
          onPrintProxies={() => setProxiesOpen(true)}
        />
      )}
      {proxiesOpen && (
        <DeckPrintDialog
          kind="proxies"
          open
          onOpenChange={setProxiesOpen}
          deckId={data.deck.id}
          deckName={data.deck.name}
          cards={builderCards}
          ownershipData={ownershipData}
          initialScope="missing"
        />
      )}
    </div>
  );
}

/**
 * Resolving the pending click is PublicDeckOverlayBridge's job, not this
 * one's: both are mounted together, and two effects would select it twice.
 */
function PublicDeckDetailPaneBridge({
  cards,
  showImages,
}: {
  cards: DeckBuilderCard[];
  showImages: boolean;
}) {
  const { items, printingsByCardId } = useDeckItems(cards);

  return (
    <SelectionDetailPane
      items={items}
      printingsByCardId={printingsByCardId}
      showImages={showImages}
      onSearchAndClose={() => {
        // No filter context for anonymous viewers; swallow the click.
      }}
    />
  );
}

/** The single owner of the pending-click effect; the paired bridge above only renders. */
function PublicDeckOverlayBridge({
  cards,
  pendingClick,
  onResolved,
  showImages,
}: {
  cards: DeckBuilderCard[];
  pendingClick: CardOpenTarget | null;
  onResolved: () => void;
  showImages: boolean;
}) {
  const { items, printingsByCardId } = useDeckItems(cards);
  const { getPreferredPrinting } = usePreferredPrinting();

  useEffect(() => {
    if (!pendingClick) {
      return;
    }
    const printing = getPreferredPrinting(pendingClick.cardId, pendingClick.preferredPrintingId);
    if (printing) {
      useSelectionStore.getState().selectCard(printing, items, "card", { zone: pendingClick.zone });
      onResolved();
    }
  }, [pendingClick, getPreferredPrinting, items, onResolved]);

  return (
    <SelectionDetailOverlays
      items={items}
      printingsByCardId={printingsByCardId}
      showImages={showImages}
      onSearchAndClose={() => {
        // No filter context for anonymous viewers; swallow the click.
      }}
    />
  );
}

function PublicDeckSkeletonPane() {
  return (
    <Pane className="@md:block">
      <CardDetailSkeleton />
    </Pane>
  );
}

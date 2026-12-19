import type { DeckOddsConfig } from "@openrift/shared/contracts/decks";
import { deckCardCount, totalQuantity, validateDeck } from "@openrift/shared/deck-rules";
import { isZoneShown, requiredZoneProgress, zoneExpected } from "@openrift/shared/deck-zones";
import { enumLabel } from "@openrift/shared/enum-label";
import { imageUrl } from "@openrift/shared/image-url";
import { setIndexById } from "@openrift/shared/set-order";
import type { DeckFormatConfig, DeckLink } from "@openrift/shared/types/api/deck";
import type { DeckFormat, DeckZone } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { WellKnown } from "@openrift/shared/well-known";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { ChipRemoveButton } from "@/components/ui/chip-remove-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MobileOptionsDrawer } from "@/features/cards/components/options-bar";
import type { SortGroupOption } from "@/features/cards/components/sort-group-controls";
import { useCards } from "@/features/cards/hooks/use-cards";
import { usePreferredPrinting } from "@/features/cards/hooks/use-preferred-printing";
import { useResponsiveColumns } from "@/features/cards/hooks/use-responsive-columns";
import { cardPageHref } from "@/features/cards/lib/card-page-href";
import type { CardOpenTarget, HoverHandler } from "@/features/cards/lib/card-row-interactions";
import { pricesQueryOptions } from "@/features/cards/lib/prices-queries";
import { useHomeCollection } from "@/features/collections/hooks/use-home-collection";
import { DeckBoxTab } from "@/features/decks/components/deck-box-tab";
import { DeckBuilderIntroBanner } from "@/features/decks/components/deck-builder-intro-banner";
import type { CardPageHrefResolver } from "@/features/decks/components/deck-card-page-link";
import { CardPageHrefContext } from "@/features/decks/components/deck-card-page-link";
import { DeckDescription, DeckLinkChips } from "@/features/decks/components/deck-description";
import { DeckHero } from "@/features/decks/components/deck-hero";
import { DeckOverviewList } from "@/features/decks/components/deck-overview-list";
import {
  PlanTabActionsContext,
  SECTION_SCROLL_MARGIN,
  TabStrip,
} from "@/features/decks/components/deck-overview-tabs";
import type { DeckOrderingControls } from "@/features/decks/components/deck-overview-view-controls";
import {
  DeckOrderingControl,
  DeckOverviewViewControls,
} from "@/features/decks/components/deck-overview-view-controls";
import { ZoneTile } from "@/features/decks/components/deck-overview-zone-tile";
import type { InferredZoneSlots } from "@/features/decks/components/deck-overview-zone-tile";
import { DeckTestBench } from "@/features/decks/components/deck-test-bench";
import { DeckTokensSection } from "@/features/decks/components/deck-tokens-section";
import { FormatConfigCard } from "@/features/decks/components/format-config-card";
import { DeckStatsBand } from "@/features/decks/components/stats/deck-stats-band";
import { DeckStatsSummary } from "@/features/decks/components/stats/deck-stats-summary";
import { useDeckStats } from "@/features/decks/hooks/use-deck-stats";
import { useOwnershipBandSources } from "@/features/decks/hooks/use-ownership-band-sources";
import { useProxyCopiesByCard } from "@/features/decks/hooks/use-proxy-copies-by-card";
import { useRuleCardJudge } from "@/features/decks/hooks/use-rule-card-judge";
import type { BattlefieldPlanPicks } from "@/features/decks/lib/battlefield-plan-tags";
import {
  battlefieldPlanTags,
  orderByBattlefieldPlan,
} from "@/features/decks/lib/battlefield-plan-tags";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import { toRuleEngineCard } from "@/features/decks/lib/deck-builder-card";
import type { DeckListGroup, DeckOverviewGroup } from "@/features/decks/lib/deck-card-group";
import { groupDeckCards } from "@/features/decks/lib/deck-card-group";
import { formatChancePct } from "@/features/decks/lib/deck-draw-odds";
import type { CopyViewFor } from "@/features/decks/lib/deck-overview-derive";
import {
  buildAddRoom,
  buildPriceTexts,
  NO_ADD_ROOM,
  NO_BANDS,
  NO_PRICE_TEXTS,
  zoneShowsAllCopies,
} from "@/features/decks/lib/deck-overview-derive";
import {
  DECK_GRID_GAP,
  phoneZoneCardWidth,
  SMALL_ZONES,
  smallZoneGridStyles,
  UNMEASURED_CARD_WIDTH,
} from "@/features/decks/lib/deck-overview-geometry";
import type { DeckListSortContext } from "@/features/decks/lib/deck-overview-list-sort";
import { sortDeckOverviewList } from "@/features/decks/lib/deck-overview-list-sort";
import {
  addProxyCoverageToBands,
  buildOwnershipCopies,
  copyPrintingId,
} from "@/features/decks/lib/deck-ownership-band";
import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";
import type { StatsFocus } from "@/features/decks/lib/deck-stats-focus";
import {
  statsFocusCount,
  statsFocusLabel,
  statsFocusOpeningChance,
} from "@/features/decks/lib/deck-stats-focus";
import { zoneEmptyHint } from "@/features/decks/lib/deck-zone-labels";
import {
  proxyCountsByZone,
  proxyCoverageByDeckEntry,
  rowOwnershipWithProxies,
} from "@/features/decks/lib/proxy-print-scope";
import { useDeckBuilderUiStore } from "@/features/decks/stores/deck-builder-ui-store";
import { useDeckOverviewViewStore } from "@/features/decks/stores/deck-overview-view-store";
import { useWorkbenchStore } from "@/features/decks/stores/workbench-store";
import { useChampionIdentifierTags, useEnumOrders, useZoneOrder } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { formatterForMarketplace } from "@/lib/format";
import { m } from "@/paraglide/messages.js";
import { useOnboardingStore } from "@/stores/onboarding-store";

interface DeckOverviewProps {
  deck: {
    id: string;
    name: string;
    format: DeckFormat;
    formatConfig: DeckFormatConfig | null;
    coverCardId?: string | null;
    coverFaceId?: string | null;
    coverPosition?: number | null;
    links?: readonly DeckLink[];
    collectionId?: string | null;
  };
  cards: DeckBuilderCard[];
  customTagAssignments: Record<string, readonly string[]>;
  ownershipData?: DeckOwnershipData;
  marketplace: Marketplace;
  getThumbnail: (cardId: string, preferredPrintingId: string | null) => string | undefined;
  onZoneClick?: (zone: DeckZone) => void;
  onViewMissing?: () => void;
  onHoverCard?: HoverHandler;
  readOnly?: boolean;
  cardListReadOnly?: boolean;
  cardListSlot?: React.ReactNode;
  showSignIn?: boolean;
  description?: string;
  onEditDescription?: () => void;
  onEditName?: () => void;
  onCardClick?: (card: CardOpenTarget) => void;
  planSlot?: React.ReactNode;
  battlefieldPlan?: BattlefieldPlanPicks | null;
  variantRailSlot?: React.ReactNode;
  heroByline?: React.ReactNode;
  heroHeading?: React.ReactNode;
  heroLead?: React.ReactNode;
  heroActions?: React.ReactNode;
  notice?: React.ReactNode;
  unknownZoneCounts?: ReadonlyMap<DeckZone, number>;
  inferredZoneSlots?: ReadonlyMap<DeckZone, InferredZoneSlots>;
  hideDeckValue?: boolean;
  oddsConfig?: DeckOddsConfig | null;
  onSaveOddsConfig?: (config: DeckOddsConfig) => void;
}

export function DeckOverview({
  deck,
  cards,
  customTagAssignments,
  ownershipData,
  marketplace,
  getThumbnail,
  onZoneClick,
  onViewMissing,
  onHoverCard,
  readOnly,
  cardListReadOnly,
  cardListSlot,
  showSignIn,
  description,
  onEditDescription,
  onEditName,
  onCardClick,
  planSlot,
  battlefieldPlan,
  variantRailSlot,
  heroByline,
  heroHeading,
  heroLead,
  heroActions,
  notice,
  unknownZoneCounts,
  inferredZoneSlots,
  hideDeckValue,
  oddsConfig,
  onSaveOddsConfig,
}: DeckOverviewProps) {
  const { zoneLabels } = useZoneOrder();
  const championIdentifierTags = useChampionIdentifierTags();
  const workbench = useWorkbenchStore((state) => state.relaxed);
  const { labels: enumLabels, orders: enumOrders } = useEnumOrders();
  const { sets, printingsById, printingsByCardId } = useCards();
  const router = useRouter();
  const resolveCardPageHref: CardPageHrefResolver = (cardId, printingId) => {
    const printing =
      (printingId ? printingsById[printingId] : undefined) ?? printingsByCardId.get(cardId)?.[0];
    return printing ? cardPageHref(router, printing) : undefined;
  };
  const { getFaceImage } = usePreferredPrinting();
  const judge = useRuleCardJudge();
  const violations = validateDeck({
    format: deck.format,
    formatConfig: deck.formatConfig,
    cards: cards.map((card) => toRuleEngineCard(card, customTagAssignments, judge)),
    championIdentifierTags,
  });
  const stats = useDeckStats(cards);
  const hasLinks = (deck.links?.length ?? 0) > 0;

  const totalCards = totalQuantity(cards);
  const { progress: requiredProgress, total: requiredTotal } = requiredZoneProgress(
    cards,
    deck.format,
  );
  const legendCard = cards.find((card) => card.zone === WellKnown.deckZone.LEGEND);
  const championCard = cards.find((card) => card.zone === WellKnown.deckZone.CHAMPION);
  const coverEntry = deck.coverCardId
    ? cards.find((card) => card.cardId === deck.coverCardId)
    : undefined;
  const coverFaceImageId =
    deck.coverCardId && deck.coverFaceId
      ? getFaceImage(deck.coverCardId, deck.coverFaceId)?.imageId
      : undefined;
  const coverThumb = deck.coverCardId
    ? coverFaceImageId
      ? imageUrl(coverFaceImageId, "400w")
      : coverEntry
        ? getThumbnail(coverEntry.cardId, coverEntry.preferredPrintingId)
        : getThumbnail(deck.coverCardId, null)
    : undefined;
  const hasLegend = legendCard !== undefined;
  const introDismissed = useOnboardingStore((state) =>
    state.dismissedIntros.includes("deck-builder"),
  );
  const dismissIntro = useOnboardingStore((state) => state.dismissIntro);
  const showIntroBanner = !readOnly && totalCards === 0 && !introDismissed;
  const fallbackHint =
    !readOnly && totalCards > 0 && !hasLegend ? m.decks_overview_pick_legend_hint() : null;

  // Gate behind hydration: SSR and the first client render must both show grid,
  // or a stored "list" pref flips the tree after hydration and trips a mismatch.
  const hydrated = useHydrated();
  const homeCollection = useHomeCollection(deck.collectionId);
  const phone = useIsMobile();
  const storedDisplayMode = useDeckOverviewViewStore((state) => state.displayMode);
  const displayModePicked = useDeckOverviewViewStore((state) => state.displayModePicked);
  const storedColumns = useDeckOverviewViewStore((state) => state.columns);
  const storedPreferOwned = useDeckOverviewViewStore((state) => state.preferOwnedPrintings);
  const storedShowAllCopies = useDeckOverviewViewStore((state) => state.showAllCopies);
  const storedShowAllRuneCopies = useDeckOverviewViewStore((state) => state.showAllRuneCopies);
  const listSortBy = useDeckOverviewViewStore((state) => state.sortBy);
  const listSortDir = useDeckOverviewViewStore((state) => state.sortDir);
  const storedGroupBy = useDeckOverviewViewStore((state) => state.groupBy);
  const storedGroupDir = useDeckOverviewViewStore((state) => state.groupDir);
  const setSortBy = useDeckOverviewViewStore((state) => state.setSortBy);
  const setSortDir = useDeckOverviewViewStore((state) => state.setSortDir);
  const setGroupBy = useDeckOverviewViewStore((state) => state.setGroupBy);
  const setGroupDir = useDeckOverviewViewStore((state) => state.setGroupDir);
  const storedStatsOpen = useDeckOverviewViewStore((state) => state.statsOpen);
  const setStatsOpen = useDeckOverviewViewStore((state) => state.setStatsOpen);
  const storedShowBands = useDeckOverviewViewStore((state) => state.showOwnershipBands);
  const storedShowPrices = useDeckOverviewViewStore((state) => state.showPrices);
  const storedShowListPrices = useDeckOverviewViewStore((state) => state.showListPrices);
  const storedShowStatsSummary = useDeckOverviewViewStore((state) => state.showStatsSummary);
  const storedStatsDomainColors = useDeckOverviewViewStore((state) => state.statsDomainColors);
  const displayMode = hydrated
    ? phone && !readOnly && !displayModePicked
      ? "list"
      : storedDisplayMode
    : "grid";
  const statsOpen = hydrated ? storedStatsOpen : true;
  const showAllCopies = hydrated && storedShowAllCopies;
  const showAllRuneCopies = hydrated && storedShowAllRuneCopies;
  const showBands = hydrated ? storedShowBands : true;
  const canPreferOwned = ownershipData !== undefined && !showSignIn;
  const preferOwned = hydrated && canPreferOwned && storedPreferOwned;
  const hydratedGroupBy = hydrated ? storedGroupBy : "type";
  const boxGroupBy: DeckListGroup =
    hydratedGroupBy === "ownership" && !canPreferOwned ? "type" : hydratedGroupBy;
  const groupBy: DeckOverviewGroup = boxGroupBy === "set" ? "type" : boxGroupBy;
  const groupDir = hydrated ? storedGroupDir : "asc";

  const columnOverride = hydrated ? storedColumns : null;
  const { containerRef, columns, autoColumns, containerWidth, measured } =
    useResponsiveColumns(columnOverride);
  const cardWidth =
    measured && columns > 0 && containerWidth > 0
      ? `${Math.floor((containerWidth - (columns - 1) * DECK_GRID_GAP) / columns)}px`
      : UNMEASURED_CARD_WIDTH;
  const cardWidthStyle = { "--deck-card-w": cardWidth } as React.CSSProperties;
  const tileColumns = measured && !phone ? columns : 1;
  const phoneAutoColumns = readOnly ? 4 : 3;
  const phoneZoneStyle = (zone: DeckZone): React.CSSProperties | undefined => {
    if (!phone || !measured || containerWidth <= 0) {
      return undefined;
    }
    const perRow =
      columnOverride === null || SMALL_ZONES.includes(zone) ? phoneAutoColumns : columnOverride;
    return {
      "--deck-card-w": `${phoneZoneCardWidth(zone, containerWidth, perRow)}px`,
    } as React.CSSProperties;
  };
  const smallZoneTemplateStyle: React.CSSProperties = {
    gridTemplateColumns: `repeat(${tileColumns}, minmax(0, 1fr))`,
  };
  const smallZoneStyles = smallZoneGridStyles(tileColumns);

  const listReadOnly = readOnly === true || cardListReadOnly === true;
  const addRoomByCardKey = listReadOnly ? NO_ADD_ROOM : buildAddRoom(cards, deck.format);

  const bandSources = useOwnershipBandSources(cards, {
    enabled: hydrated && canPreferOwned,
    homeCollectionId: deck.collectionId,
  });
  const proxiesByCard = useProxyCopiesByCard(hydrated && canPreferOwned, {
    homeCollectionId: deck.collectionId ?? null,
  });
  const proxyCoverage = proxyCoverageByDeckEntry(
    cards,
    proxiesByCard,
    (card) => rowOwnership(ownershipData, card)?.unowned ?? 0,
  );
  const proxyCounts = proxyCountsByZone(cards, proxyCoverage);
  const bandsActive = showBands && canPreferOwned && displayMode !== "list";
  const ownedPrintingByCardId = ownershipData?.ownedPrintingByCardId;
  // Computed whenever sources are up, not just while bands show: the stats
  // band's ownership lens reads the same split in any display mode.
  const ownershipCopies =
    canPreferOwned && bandSources
      ? buildOwnershipCopies(cards, bandSources, ownedPrintingByCardId, preferOwned)
      : undefined;
  const ownershipSegmentsByCardKey = ownershipCopies?.bands;
  const copyPrintingIdFor = (card: DeckBuilderCard, copyIndex: number) =>
    preferOwned && ownershipCopies ? copyPrintingId(ownershipCopies, card, copyIndex) : undefined;
  const bandByCardKey =
    bandsActive && ownershipSegmentsByCardKey
      ? addProxyCoverageToBands(cards, ownershipSegmentsByCardKey, proxiesByCard)
      : NO_BANDS;

  // priceMap only prices owned printings; display printings are already priced by ownership.
  const showPrices = hydrated && storedShowPrices;
  const showListPrices = hydrated ? storedShowListPrices : true;
  const { data: priceMap } = useQuery(pricesQueryOptions);
  const gridPricesShown = showPrices && displayMode !== "list" && ownershipData !== undefined;
  const priceTextByCardKey =
    gridPricesShown && ownershipData
      ? buildPriceTexts(cards, ownershipData, preferOwned, priceMap, marketplace)
      : NO_PRICE_TEXTS;
  const copyViewFor: CopyViewFor = (card, copyIndex) => {
    const printingId = copyPrintingIdFor(card, copyIndex);
    if (!printingId) {
      return;
    }
    const cents = gridPricesShown ? priceMap?.get(printingId, marketplace) : undefined;
    return {
      printingId,
      thumbnail: getThumbnail(card.cardId, printingId),
      priceText: cents === undefined ? undefined : formatterForMarketplace(marketplace)(cents),
    };
  };

  /**
   * Deliberately not art-gated: image-rendering consumers check art themselves,
   * while a row's set code, rarity and price follow the owned printing regardless.
   */
  const ownedPrintingFor = (cardId: string) =>
    preferOwned ? ownershipData?.ownedPrintingByCardId.get(cardId) : undefined;

  const resolveThumbnail = (cardId: string, preferredPrintingId: string | null) => {
    const owned = ownedPrintingFor(cardId);
    if (owned?.imageId) {
      return imageUrl(owned.imageId, "400w");
    }
    return getThumbnail(cardId, preferredPrintingId);
  };

  /**
   * The share page's payload is keyed by the deck's own printings; an owned
   * printing id finds nothing there, so read-only surfaces keep the entry's own.
   */
  const resolveHoverPrintingId = (cardId: string, preferredPrintingId: string | null) => {
    const owned = ownedPrintingFor(cardId);
    if (!readOnly && owned?.imageId) {
      return owned.id;
    }
    return preferredPrintingId;
  };

  const hoverBenchCard: HoverHandler | undefined = onHoverCard
    ? (cardId, preferredPrintingId) =>
        cardId
          ? onHoverCard(cardId, resolveHoverPrintingId(cardId, preferredPrintingId ?? null))
          : onHoverCard(null)
    : undefined;

  const getOwnershipEntry = (card: DeckBuilderCard) =>
    rowOwnershipWithProxies(ownershipData, proxyCoverage, card);
  const overviewSortContext: DeckListSortContext = {
    getEntry: getOwnershipEntry,
    rarityOrder: enumOrders.rarities,
    setIndexById: setIndexById(sets),
    getRowPrice: (card) => {
      const owned = ownedPrintingFor(card.cardId);
      if (owned && priceMap) {
        return priceMap.get(owned.id, marketplace);
      }
      const entry = getOwnershipEntry(card);
      return entry?.cheapestPrice ?? entry?.displayPrice;
    },
    getRowRarity: (card) =>
      (ownedPrintingFor(card.cardId) ?? getOwnershipEntry(card)?.displayPrinting)?.rarity,
    getRowPrinting: (card) =>
      ownedPrintingFor(card.cardId) ?? getOwnershipEntry(card)?.displayPrinting,
  };
  const sortZoneCards = (zoneCards: DeckBuilderCard[]) =>
    sortDeckOverviewList(zoneCards, listSortBy, listSortDir, overviewSortContext);
  const groupZoneCards = (zoneCards: DeckBuilderCard[]) =>
    groupDeckCards(zoneCards, groupBy, groupDir, {
      typeLabels: enumLabels.cardTypes,
      domainLabels: enumLabels.domains,
      domainOrder: enumOrders.domains,
      getEntry: getOwnershipEntry,
    });

  const groupOptions: SortGroupOption<DeckListGroup>[] = [
    { value: "type", label: m.decks_overview_group_type() },
    { value: "energy", label: m.decks_overview_group_energy() },
    { value: "domain", label: m.decks_overview_group_domain() },
    ...(canPreferOwned
      ? [{ value: "ownership" as const, label: m.decks_overview_group_ownership() }]
      : []),
    { value: "none", label: m.decks_overview_group_none() },
  ];

  const tab = useDeckBuilderUiStore((state) => state.overviewTab);
  const setTab = useDeckBuilderUiStore((state) => state.setOverviewTab);
  const collapsedZones = useDeckBuilderUiStore((state) => state.collapsedZones);
  const toggleZoneCollapsed = useDeckBuilderUiStore((state) => state.toggleZoneCollapsed);

  const [statsFocus, setStatsFocus] = useState<StatsFocus | null>(null);
  const statsInTab = phone || cardListReadOnly === true;
  const hasStatsSummary = statsInTab && !readOnly;
  const showStatsSummary = !hydrated || storedShowStatsSummary;
  const statsDomainColors = hydrated && storedStatsDomainColors;
  const applyStatsFocus = (focus: StatsFocus) => {
    const isSame =
      statsFocus !== null && statsFocus.kind === focus.kind && statsFocus.value === focus.value;
    setStatsFocus(isSame ? null : focus);
    if (statsInTab && !isSame) {
      setTab("overview");
    }
  };
  const focusOpeningChance = statsFocus ? statsFocusOpeningChance(cards, statsFocus) : null;
  // A stale "plan" (e.g. after switching to a local deck) falls back to the deck view.
  const showPlanTab = planSlot !== undefined;
  const showBoxTab = homeCollection !== undefined && !readOnly;
  const tabAvailable =
    tab === "overview" ||
    tab === "test" ||
    (tab === "plan" && showPlanTab) ||
    (tab === "box" && showBoxTab) ||
    (tab === "stats" && statsInTab);
  const activeTab = tabAvailable ? tab : "overview";
  const [planActionsSlot, setPlanActionsSlot] = useState<HTMLDivElement | null>(null);
  const showOverviewContent = activeTab === "overview";

  const ordering: DeckOrderingControls = {
    sortBy: listSortBy,
    sortDir: listSortDir,
    onSortByChange: setSortBy,
    onSortDirChange: setSortDir,
    groupOptions,
    groupBy,
    groupDir,
    onGroupByChange: setGroupBy,
    onGroupDirChange: setGroupDir,
  };
  const boxOrdering: DeckOrderingControls = {
    ...ordering,
    groupOptions: groupOptions.toSpliced(3, 0, { value: "set", label: m.cards_filter_group_set() }),
    groupBy: boxGroupBy,
  };

  const renderViewControls = (compact: boolean) =>
    totalCards > 0 && (
      <DeckOverviewViewControls
        compact={compact}
        paneToggle={!workbench}
        displayMode={displayMode}
        ordering={ordering}
        columnOverride={columnOverride}
        autoColumns={phone ? phoneAutoColumns : autoColumns}
        showAllCopies={showAllCopies}
        showAllRuneCopies={showAllRuneCopies}
        showBands={showBands}
        showPrices={displayMode === "list" ? showListPrices : showPrices}
        showStatsSummary={showStatsSummary}
        hasStatsSummary={hasStatsSummary}
        statsDomainColors={statsDomainColors}
        preferOwned={preferOwned}
        canPreferOwned={canPreferOwned}
        hasOwnershipData={ownershipData !== undefined}
      />
    );

  const showList = totalCards > 0 && displayMode === "list";

  const planTags = battlefieldPlanTags(battlefieldPlan, deck.format);
  const zoneCardsFor = (zone: DeckZone) => {
    const zoneCards = cards.filter((card) => card.zone === zone);
    return zone === WellKnown.deckZone.BATTLEFIELD
      ? orderByBattlefieldPlan(zoneCards, planTags)
      : zoneCards;
  };

  const renderZone = (zone: DeckZone, style?: React.CSSProperties) => (
    <ZoneTile
      key={zone}
      deckId={deck.id}
      collapsedZones={collapsedZones}
      onToggleCollapsed={toggleZoneCollapsed}
      bandByCardKey={bandByCardKey}
      priceTextByCardKey={priceTextByCardKey}
      addRoomByCardKey={addRoomByCardKey}
      resolveHoverPrintingId={resolveHoverPrintingId}
      showAllCopies={zoneShowsAllCopies(zone, showAllCopies, showAllRuneCopies)}
      statsFocus={statsFocus}
      groupCards={groupZoneCards}
      sortCards={sortZoneCards}
      groupBy={groupBy}
      groupDir={groupDir}
      getOwnershipEntry={getOwnershipEntry}
      copyViewFor={copyViewFor}
      zone={zone}
      label={enumLabel(zoneLabels, zone)}
      cards={zoneCardsFor(zone)}
      planTags={zone === WellKnown.deckZone.BATTLEFIELD ? planTags : undefined}
      allCards={cards}
      expected={zoneExpected(zone, deck.format, cards)}
      emptyHint={zoneEmptyHint(zone, deck.format)}
      unknownCount={unknownZoneCounts?.get(zone) ?? 0}
      inferredSlots={inferredZoneSlots?.get(zone)}
      format={deck.format}
      zoneViolations={violations.filter(
        (violation) => violation.zone === zone && !violation.cardId,
      )}
      style={{ ...style, ...phoneZoneStyle(zone) }}
      onClick={onZoneClick ? () => onZoneClick(zone) : undefined}
      onHoverCard={onHoverCard}
      getThumbnail={resolveThumbnail}
      readOnly={listReadOnly}
      countsOnlyUnfinished={cardListReadOnly === true}
      onCardClick={onCardClick}
    />
  );

  // Derived from the catalog, which suspends, so it waits for hydration like
  // the ownership-band bridge does.
  const tokensSection = hydrated ? (
    <Suspense fallback={null}>
      <DeckTokensSection
        cards={cards}
        variant={showList ? "list" : "grid"}
        onHoverCard={onHoverCard}
      />
    </Suspense>
  ) : null;

  return (
    <CardPageHrefContext value={resolveCardPageHref}>
      <div className="@container flex flex-col gap-6 px-1 pt-3 pb-4">
        <DeckHero
          name={deck.name}
          format={deck.format}
          violations={violations}
          totalCards={deckCardCount(cards)}
          requiredProgress={requiredProgress}
          requiredTotal={requiredTotal}
          legend={legendCard}
          champion={championCard}
          getThumbnail={resolveThumbnail}
          cover={
            coverThumb ? { thumbnail: coverThumb, position: deck.coverPosition ?? null } : undefined
          }
          domainDistribution={stats.domainDistribution}
          ownershipData={ownershipData}
          proxyCounts={proxyCounts}
          hideValue={hideDeckValue}
          marketplace={marketplace}
          showSignIn={showSignIn}
          onViewMissing={onViewMissing}
          onCardClick={onCardClick}
          onEditName={readOnly ? undefined : onEditName}
          box={
            showBoxTab && homeCollection
              ? { name: homeCollection.name, onOpen: () => setTab("box") }
              : undefined
          }
          byline={heroByline}
          heading={heroHeading}
          lead={heroLead}
          actions={heroActions}
          footer={variantRailSlot}
        />
        {notice}
        <TabStrip
          tab={activeTab}
          onTabChange={setTab}
          showPlanTab={showPlanTab}
          showBoxTab={showBoxTab}
          showStatsTab={statsInTab}
          deckTabLabel={cardListReadOnly ? m.decks_workbench_tab_cards() : undefined}
          trailingMobile={
            activeTab === "overview" ? (
              renderViewControls(true)
            ) : activeTab === "box" ? (
              <MobileOptionsDrawer>
                <DeckOrderingControl compact ordering={boxOrdering} />
              </MobileOptionsDrawer>
            ) : undefined
          }
          trailing={
            activeTab === "overview" ? (
              renderViewControls(false)
            ) : activeTab === "box" ? (
              <DeckOrderingControl ordering={boxOrdering} />
            ) : activeTab === "plan" ? (
              // Plan editor's actions portal in here once the ref lands (PlanTabActionsContext).
              <div ref={setPlanActionsSlot} className="flex items-center gap-2" />
            ) : undefined
          }
        />
        {showOverviewContent && hasStatsSummary && showStatsSummary && (
          <DeckStatsSummary
            cards={cards}
            stats={stats}
            cardTypeLabels={enumLabels.cardTypes}
            onShowAll={() => setTab("stats")}
          />
        )}
        {showOverviewContent && (
          <FormatConfigCard
            deckId={deck.id}
            format={deck.format}
            formatConfig={deck.formatConfig}
            readOnly={readOnly}
          />
        )}
        {showOverviewContent && (description || hasLinks) && (
          <Callout variant="inset" className="flex items-start gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {description && (
                <DeckDescription
                  text={description}
                  className="text-muted-foreground max-w-prose min-w-0 text-sm"
                  onHoverCard={onHoverCard}
                  onCardClick={onCardClick}
                />
              )}
              {hasLinks && <DeckLinkChips links={deck.links ?? []} />}
            </div>
            {!readOnly && onEditDescription && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="-my-1 -mr-1 shrink-0"
                      aria-label={m.decks_overview_edit_description()}
                      onClick={onEditDescription}
                    />
                  }
                >
                  <PencilIcon className="size-4" />
                </TooltipTrigger>
                <TooltipContent>{m.decks_overview_edit_description()}</TooltipContent>
              </Tooltip>
            )}
          </Callout>
        )}
        {showOverviewContent && showIntroBanner && (
          <DeckBuilderIntroBanner
            format={deck.format}
            onDismiss={() => dismissIntro("deck-builder")}
          />
        )}
        {showOverviewContent && fallbackHint && <p className="text-sm">{fallbackHint}</p>}

        {activeTab === "plan" && (
          <PlanTabActionsContext value={planActionsSlot}>{planSlot}</PlanTabActionsContext>
        )}

        {/* No server snapshot for the live copies feed, so it waits for hydration too. */}
        {activeTab === "box" && hydrated && homeCollection && (
          <DeckBoxTab
            key={deck.id}
            deckId={deck.id}
            cards={cards}
            homeCollectionId={homeCollection.id}
            homeCollectionName={homeCollection.name}
            missingCount={ownershipData?.missingCount ?? 0}
            onViewMissing={onViewMissing}
            sortCards={sortZoneCards}
            groupCards={groupZoneCards}
            groupBy={boxGroupBy}
            groupDir={groupDir}
            setOrder={sets}
            onCardClick={onCardClick}
            onHoverCard={onHoverCard}
          />
        )}

        {activeTab === "test" && (
          <DeckTestBench
            cards={cards}
            deckId={deck.id}
            oddsConfig={oddsConfig}
            onSaveOddsConfig={onSaveOddsConfig}
            getThumbnail={resolveThumbnail}
            onHoverCard={hoverBenchCard}
            onCardClick={onCardClick}
          />
        )}

        {showOverviewContent && !statsInTab && (
          <DeckStatsBand
            cards={cards}
            stats={stats}
            ownershipData={ownershipData}
            ownershipSegmentsByCardKey={ownershipSegmentsByCardKey}
            ownedPrintingFor={ownedPrintingFor}
            enumLabels={enumLabels}
            enumOrders={enumOrders}
            statsFocus={statsFocus}
            applyStatsFocus={applyStatsFocus}
            showDomainColors={statsDomainColors}
            statsOpen={statsOpen}
            onStatsOpenChange={setStatsOpen}
          />
        )}

        {showOverviewContent && cardListSlot}
        {showOverviewContent && !cardListSlot && (
          <div id="deck-cards" style={{ scrollMarginTop: SECTION_SCROLL_MARGIN }}>
            {statsFocus && (
              <div className="mb-3 flex">
                <span className="border-primary/40 bg-primary/10 flex max-w-full items-center gap-1.5 rounded-2xl border py-1 pr-2 pl-3 text-sm sm:rounded-full">
                  <span className="flex min-w-0 flex-col gap-x-1.5 sm:flex-row sm:items-center">
                    <span>
                      {statsFocusLabel(statsFocus, enumLabels.cardTypes, enumLabels.rarities)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      <span className="hidden sm:inline">· </span>
                      {m.decks_overview_focus_in_deck({
                        count: statsFocusCount(cards, statsFocus),
                      })}
                      {focusOpeningChance !== null && (
                        <>
                          {" · "}
                          {m.decks_overview_focus_opening_hand({
                            chance: formatChancePct(focusOpeningChance),
                          })}
                        </>
                      )}
                    </span>
                  </span>
                  <ChipRemoveButton
                    aria-label={m.decks_overview_focus_clear()}
                    className="shrink-0"
                    onClick={() => setStatsFocus(null)}
                  />
                </span>
              </div>
            )}
            {showList ? (
              <DeckOverviewList
                cards={cards}
                format={deck.format}
                violations={violations}
                getEntry={getOwnershipEntry}
                showOwnership={canPreferOwned && showBands}
                showPrices={showListPrices}
                showAllCopies={showAllCopies}
                showAllRuneCopies={showAllRuneCopies}
                copyPrintingIdFor={copyPrintingIdFor}
                marketplace={marketplace}
                sortBy={listSortBy}
                sortDir={listSortDir}
                groupBy={groupBy}
                groupDir={groupDir}
                statsFocus={statsFocus}
                ownedPrintingFor={ownedPrintingFor}
                resolveHoverPrintingId={resolveHoverPrintingId}
                onZoneClick={onZoneClick}
                onHoverCard={onHoverCard}
                onCardClick={onCardClick}
                draggable={!listReadOnly}
                countsOnlyUnfinished={cardListReadOnly === true}
                tokensSlot={tokensSection}
                planTags={planTags}
              />
            ) : (
              <div ref={containerRef} style={cardWidthStyle} className="flex flex-col gap-8">
                {/* Column gap must match the thumb gap (card width derives from it),
                  or a two-card tile comes out short and wraps. */}
                <div className="grid gap-x-1.5 gap-y-8" style={smallZoneTemplateStyle}>
                  {SMALL_ZONES.map((zone) => renderZone(zone, smallZoneStyles[zone]))}
                </div>
                {isZoneShown(WellKnown.deckZone.LEGEND_OPTIONS, deck.format, cards) &&
                  renderZone(WellKnown.deckZone.LEGEND_OPTIONS)}
                {renderZone(WellKnown.deckZone.MAIN)}
                {isZoneShown(WellKnown.deckZone.SIDEBOARD, deck.format, cards) &&
                  renderZone(WellKnown.deckZone.SIDEBOARD)}
                {cards.some((card) => card.zone === WellKnown.deckZone.OVERFLOW) &&
                  renderZone(WellKnown.deckZone.OVERFLOW)}
                {tokensSection}
              </div>
            )}
          </div>
        )}

        {activeTab === "stats" && (
          <DeckStatsBand
            cards={cards}
            stats={stats}
            ownershipData={ownershipData}
            ownershipSegmentsByCardKey={ownershipSegmentsByCardKey}
            ownedPrintingFor={ownedPrintingFor}
            enumLabels={enumLabels}
            enumOrders={enumOrders}
            statsFocus={statsFocus}
            applyStatsFocus={applyStatsFocus}
            showDomainColors={statsDomainColors}
            statsOpen
          />
        )}
      </div>
    </CardPageHrefContext>
  );
}

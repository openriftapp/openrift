import type { AdminAuditEventResponse } from "@openrift/shared/contracts/admin/audit-events";
import type { CardBanResponse } from "@openrift/shared/contracts/admin/card-bans";
import type { ReviewQueueItem } from "@openrift/shared/contracts/admin/catalog-review";
import type {
  CardSubmissionSummaryResponse,
  MissingImagePrinting,
} from "@openrift/shared/contracts/card-submissions";
import { makeCard, makePrinting } from "@openrift/shared/test-factories";
import type {
  AdminCardDetailResponse,
  AdminCardResponse,
  AdminPrintingResponse,
  CandidateCardResponse,
  CandidatePrintingResponse,
  ProviderSettingResponse,
} from "@openrift/shared/types/api/admin";
import type { CardTradeResponse } from "@openrift/shared/types/api/card-trade";
import type { CollectionResponse, CopyResponse } from "@openrift/shared/types/api/collection";
import type { MetaPlayerDetailResponse, MetaPlayerFinish } from "@openrift/shared/types/api/meta";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { TradePreference } from "@openrift/shared/types/api/trade-preferences";
import type { Card, CardErrata, Printing } from "@openrift/shared/types/catalog";
import type { CardType, DeckZone, Domain, SuperType } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";

import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type { CardOwnership } from "@/features/decks/lib/deck-ownership-types";
import type { CardViewerItem } from "@/lib/card-viewer-types";

export const EMPTY_TRADE_PREFERENCE: TradePreference = {
  pricePref: null,
  priceAbsoluteCents: null,
  tradeType: null,
};

let idCounter = 0;

function nextId(): string {
  idCounter++;
  return `00000000-0000-0000-0000-${String(idCounter).padStart(12, "0")}`;
}

export function resetIdCounter(): void {
  idCounter = 0;
}

export function stubCopy(overrides: Partial<CopyResponse> = {}): CopyResponse {
  return {
    id: nextId(),
    printingId: nextId(),
    collectionId: nextId(),
    groupId: null,
    onLoan: false,
    reserved: false,
    condition: null,
    grader: null,
    grade: null,
    notesPublic: null,
    notesPrivate: null,
    isAltered: false,
    isProxy: false,
    links: [],
    ...overrides,
  };
}

export function stubCollection(overrides: Partial<CollectionResponse> = {}): CollectionResponse {
  return {
    id: nextId(),
    name: "Binder",
    description: null,
    availableForDeckbuilding: true,
    sidebarHidden: false,
    isInbox: false,
    sortOrder: 0,
    isPublic: false,
    shareToken: null,
    copyCount: 0,
    totalValueCents: null,
    unpricedCopyCount: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    groupId: null,
    groupSlug: null,
    groupName: null,
    viewerCanAdmin: true,
    homeDecks: [],
    purpose: null,
    ...overrides,
  };
}

/** Adds the web fixtures' generated slug and stat line on top of the shared defaults. */
export function stubCard(overrides: Partial<Card> = {}): Card {
  return makeCard({
    slug: `RB1-${nextId().slice(-3)}`,
    might: 1,
    energy: 1,
    power: 1,
    mightBonus: 0,
    ...overrides,
  });
}

export function stubPrinting(
  overrides: Omit<Partial<Printing>, "card"> & { card?: Partial<Card> } = {},
): Printing {
  // Drawn before the card so a fixture's generated ids stay stable
  // regardless of what the shared defaults do.
  const id = overrides.printingId ?? nextId();
  const cardId = overrides.cardId ?? nextId();
  const { card: cardOverrides, ...printingOverrides } = overrides;
  const card = stubCard(cardOverrides);
  return makePrinting({
    printingId: id,
    cardId,
    shortCode: card.slug,
    setId: nextId(),
    setSlug: "RB1",
    artist: "Test Artist",
    publicCode: card.slug.toLowerCase(),
    ...printingOverrides,
    card,
  });
}

export function stubMissingImagePrinting(
  index: number,
  overrides: Partial<MissingImagePrinting> = {},
): MissingImagePrinting {
  return {
    printingId: `printing-${index}`,
    side: 1,
    cardSlug: `card-${index}`,
    cardName: `Card ${index}`,
    setSlug: "ogn",
    setName: "Origins",
    shortCode: `OGN-${index}`,
    publicCode: `OGN-${index}`,
    finish: "foil",
    language: "DE",
    copies: 2,
    ...overrides,
  };
}

export function stubCardViewerItem(
  overrides: Omit<Partial<Printing>, "card"> & { card?: Partial<Card> } = {},
): CardViewerItem {
  const printing = stubPrinting(overrides);
  return { id: printing.printingId, printing };
}

/**
 * Prices are major units verbatim, unlike `priceLookupFromMap` which converts
 * wire cents.
 */
export function stubPriceLookup(
  prices: Record<string, Partial<Record<Marketplace, number>>>,
): PriceLookup {
  return {
    get: (printingId, marketplace) => prices[printingId]?.[marketplace],
    has: (printingId) => prices[printingId] !== undefined,
  };
}

export function stubDeckBuilderCard(overrides: Partial<DeckBuilderCard> = {}): DeckBuilderCard {
  const cardType = overrides.cardType ?? overrides.cardTypes?.[0] ?? ("unit" as CardType);
  return {
    cardId: overrides.cardId ?? nextId(),
    zone: "main" as DeckZone,
    quantity: 1,
    preferredPrintingId: null,
    cardName: "Test Card",
    cardType,
    cardTypes: [cardType],
    superTypes: [] as SuperType[],
    domains: [] as Domain[],
    tags: [],
    keywords: [],
    maxCopiesOverride: null,
    additionalLegendCount: null,
    banned: false,
    energy: 1,
    might: 1,
    power: 1,
    ...overrides,
  };
}

export function stubCardOwnership(overrides: Partial<CardOwnership> = {}): CardOwnership {
  const name = overrides.cardName ?? "Test Card";
  const displayPrintingId = nextId();
  return {
    cardId: nextId(),
    cardName: name,
    cardSlug: "test-card",
    displayName: name,
    zone: "main",
    needed: 1,
    owned: 0,
    shortfall: 1,
    unowned: (overrides.shortfall ?? 1) - (overrides.locked ?? 0),
    locked: 0,
    lockedLoaned: 0,
    lockedReserved: 0,
    lockedExcluded: 0,
    borrowed: 0,
    borrowedBefore: 0,
    incoming: 0,
    displayPrice: undefined,
    cheapestPrice: undefined,
    cheapestPrinting: undefined,
    displayPrinting: {
      id: displayPrintingId,
      sideKey: displayPrintingId,
      language: "EN",
      shortCode: "OGN-001",
      setId: "set-origins",
      rarity: "common",
      imageId: undefined,
      landscape: false,
    },
    ...overrides,
  };
}

const META_PLAYER_LEGEND: NonNullable<MetaPlayerFinish["legend"]> = {
  cardId: "legend-lux",
  name: "Lux, Lady of Luminosity",
  character: "Lux",
  epithet: "Lady of Luminosity",
  slug: "lady-of-luminosity",
  imageId: "img-lux",
  domains: ["calm"],
  archiveSlug: "lux-lady-of-luminosity",
};

type MetaPlayerFinishOverrides = Partial<Omit<MetaPlayerFinish, "event">> & {
  event?: Partial<MetaPlayerFinish["event"]>;
};

/** Pass `legend: null` for a row no source named a legend for. */
export function makeMetaPlayerFinish(overrides: MetaPlayerFinishOverrides = {}): MetaPlayerFinish {
  const { event, ...rest } = overrides;
  return {
    playerId: nextId(),
    rank: 1,
    rankIsTier: false,
    wins: 6,
    losses: 1,
    draws: 0,
    shareToken: null,
    listStatus: "none",
    legend: { ...META_PLAYER_LEGEND },
    ...rest,
    event: {
      slug: "summoner-skirmish",
      name: "Summoner Skirmish",
      eventDate: "2026-08-01",
      format: "constructed",
      tier: "local",
      country: "DE",
      playerCount: 64,
      ...event,
    },
  };
}

export function makeMetaPlayerDetail(
  overrides: Partial<MetaPlayerDetailResponse> = {},
): MetaPlayerDetailResponse {
  return {
    key: "pnrenata",
    name: "Renata",
    finishes: [makeMetaPlayerFinish()],
    ...overrides,
  };
}

export function makeReviewQueueItem(overrides: Partial<ReviewQueueItem> = {}): ReviewQueueItem {
  return {
    id: nextId(),
    kind: "correction",
    provider: "usersubmission",
    isContributor: true,
    submitterName: "Renata",
    cardName: "Lux, Lady of Luminosity",
    normName: "lux-lady-of-luminosity",
    cardSlug: "OGN-001",
    candidateCardId: nextId(),
    note: null,
    changedFields: 3,
    uncheckedPrintings: 0,
    newPrintings: 0,
    createdAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeAdminCard(overrides: Partial<AdminCardResponse> = {}): AdminCardResponse {
  return {
    id: nextId(),
    slug: "OGN-001",
    name: "Lux, Lady of Luminosity",
    types: ["unit"],
    superTypes: [],
    domains: ["calm"],
    might: 3,
    energy: 2,
    power: 1,
    mightBonus: null,
    keywords: [],
    errata: [],
    tags: [],
    maxCopiesOverride: null,
    additionalLegendCount: null,
    comment: null,
    ...overrides,
  };
}

export function makeCandidateCard(
  overrides: Partial<CandidateCardResponse> = {},
): CandidateCardResponse {
  return {
    id: nextId(),
    provider: "usersubmission",
    externalId: "ogn-001--2026-09-01--user",
    shortCode: "OGN-001",
    energy: 2,
    power: 1,
    might: 3,
    superTypes: [],
    types: ["unit"],
    name: "Lux, Lady of Luminosity",
    domains: ["calm"],
    rulesText: null,
    effectText: null,
    mightBonus: null,
    tags: [],
    extraData: null,
    checkedAt: null,
    dismissedValues: {},
    submittedByUserId: nextId(),
    submittedByName: "Renata",
    submissionNote: null,
    ...overrides,
  };
}

export function makeAdminPrinting(
  overrides: Partial<AdminPrintingResponse> = {},
): AdminPrintingResponse {
  return {
    id: nextId(),
    side: 1,
    faceId: "face-1",
    pairedFace: null,
    cardId: nextId(),
    setId: "set-origins",
    setName: "Origins",
    setSlug: "ogn",
    shortCode: "OGN-001",
    rarity: "common",
    artVariant: "standard",
    isSigned: false,
    isOvernumbered: false,
    markerSlugs: [],
    distributionChannelSlugs: [],
    finish: "nonfoil",
    size: "standard",
    artist: "Test Artist",
    publicCode: "OGN-001/300",
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    printedName: null,
    printedYear: 2026,
    language: "EN",
    comment: null,
    releasedAt: null,
    releasePrecision: null,
    setReleasedAt: null,
    setReleasePrecision: null,
    announcedAt: null,
    expectedPrintingId: "OGN-001",
    canonicalRank: 0,
    fallbackArtMode: "auto",
    fallbackImageFileId: null,
    ...overrides,
  };
}

export function makeCandidatePrinting(
  overrides: Partial<CandidatePrintingResponse> = {},
): CandidatePrintingResponse {
  return {
    id: nextId(),
    candidateCardId: nextId(),
    printingId: null,
    shortCode: "OGN-001",
    setId: "ogn",
    setName: "Origins",
    rarity: "common",
    artVariant: "standard",
    isSigned: false,
    isOvernumbered: false,
    markerSlugs: [],
    distributionChannelSlugs: [],
    finish: "nonfoil",
    size: "standard",
    artist: "Test Artist",
    publicCode: "OGN-001/300",
    printedRulesText: null,
    printedEffectText: null,
    imageUrl: null,
    imageMatch: null,
    flavorText: null,
    externalId: "ogn-001",
    extraData: null,
    language: "EN",
    printedName: null,
    printedYear: 2026,
    releasedAt: null,
    releasePrecision: null,
    announcedAt: null,
    checkedAt: null,
    dismissedValues: {},
    pairedSide: null,
    ...overrides,
  };
}

export function makeProviderSetting(
  overrides: Partial<ProviderSettingResponse> = {},
): ProviderSettingResponse {
  return {
    provider: "gallery",
    sortOrder: 0,
    isHidden: false,
    isFavorite: false,
    helperReviewable: false,
    ...overrides,
  };
}

export function makeAdminCardDetail(
  overrides: Partial<AdminCardDetailResponse> = {},
): AdminCardDetailResponse {
  const card = overrides.card === undefined ? makeAdminCard() : overrides.card;
  return {
    card,
    displayName: card?.name ?? "Lux, Lady of Luminosity",
    sources: [],
    printings: [],
    candidatePrintings: [],
    candidatePrintingGroups: [],
    expectedCardId: card?.slug ?? "OGN-001",
    printingImages: [],
    setTotals: {},
    marketplaceMappings: [],
    ...overrides,
  };
}

export function makeAuditEvent(
  overrides: Partial<AdminAuditEventResponse> = {},
): AdminAuditEventResponse {
  return {
    id: nextId(),
    actorUserId: nextId(),
    actorName: "Renata",
    actorEmail: "renata@openrift.test",
    action: "card.accept-field",
    entityType: "card",
    entityId: nextId(),
    entityLabel: "Lux, Lady of Luminosity",
    cardSlug: "OGN-001",
    oldValues: { energy: 2 },
    newValues: { energy: 3 },
    createdAt: "2026-09-01T12:00:00.000Z",
    ...overrides,
  };
}

export function makeCardBan(overrides: Partial<CardBanResponse> = {}): CardBanResponse {
  return {
    id: nextId(),
    cardId: nextId(),
    formatId: "constructed",
    formatName: "Constructed",
    circuit: null,
    bannedAt: "2026-08-01",
    reason: "Locks the board out of every deck",
    createdAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeCardErrata(overrides: Partial<CardErrata> = {}): CardErrata {
  return {
    language: "EN",
    correctedRulesText: "Deal 2 damage to a unit you do not control.",
    correctedEffectText: null,
    source: "Rules update, August 2026",
    sourceUrl: "https://rules.example.test/2026-08",
    effectiveDate: "2026-08-15",
    ...overrides,
  };
}

export function stubCardTrade(overrides: Partial<CardTradeResponse> = {}): CardTradeResponse {
  return {
    id: "trade-1",
    groupId: "group-1",
    groupSlug: "the-group",
    groupName: "The Group",
    role: "receiver",
    initiator: "receiver",
    counterparty: {
      userId: "user-2",
      name: "Robin",
      image: null,
      gravatarHash: "hash",
      contactMethods: [],
    },
    printingId: "printing-1",
    cardId: "card-1",
    quantity: 1,
    status: "pending",
    createdAt: "2026-05-29T10:00:00.000Z",
    updatedAt: "2026-05-29T10:00:00.000Z",
    acceptedAt: null,
    completedAt: null,
    closedAt: null,
    expiresAt: null,
    viewerSyncAppliedAt: null,
    counterpartySyncAppliedAt: null,
    viewerWishEntryId: null,
    autoAccepted: false,
    recipientSeenAt: null,
    actionNeeded: null,
    ...overrides,
  };
}

export function makeSubmissionSummary(
  overrides: Partial<CardSubmissionSummaryResponse> = {},
): CardSubmissionSummaryResponse {
  return {
    pending: 0,
    accepted: 0,
    submissions: { used: 0, limit: 50, freesAt: null },
    photos: { used: 0, limit: 50, freesAt: null, bytesUsed: 0, bytesLimit: 200 * 1024 * 1024 },
    ...overrides,
  };
}

import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import { cheapestPricedPrinting } from "@openrift/shared/card-price";
import { deckCardKey } from "@openrift/shared/deck-cards";
import { REQUIRED_ZONES, isCountedZone } from "@openrift/shared/deck-zones";
import { preferredPrinting } from "@openrift/shared/printing-select";
import { ownedTotalsByCard, sideKey } from "@openrift/shared/printing-side";
import type { PriceLookup } from "@openrift/shared/types/api/pricing";
import type { Printing } from "@openrift/shared/types/catalog";
import type { DeckZone } from "@openrift/shared/types/enums";
import type { Marketplace } from "@openrift/shared/types/pricing";
import { WellKnown } from "@openrift/shared/well-known";

import { usePrices } from "@/features/cards/hooks/use-prices";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import type {
  CardOwnership,
  DeckOwnershipData,
  OwnershipPrinting,
} from "@/features/decks/lib/deck-ownership-types";
import { coveredByPairPartner } from "@/features/decks/lib/pair-copy-cover";
import { useEffectiveLanguageOrder } from "@/hooks/use-effective-language-order";
import { m } from "@/paraglide/messages.js";

export function toOwnershipPrinting(printing: Printing): OwnershipPrinting {
  return {
    id: printing.printingId,
    sideKey: sideKey(printing),
    language: printing.language,
    shortCode: printing.shortCode,
    pairedSide: printing.pairedSide && { shortCode: printing.pairedSide.shortCode },
    setId: printing.setId,
    rarity: printing.rarity,
    imageId: printing.images[0]?.imageId,
    landscape: getOrientation(printing.card.types) === "landscape",
  };
}

/** Only meaningful when `entry.locked > 0`. */
export function lockedReasonText(entry: CardOwnership, count = entry.locked): string {
  const reasons: string[] = [];
  if (entry.lockedLoaned > 0) {
    reasons.push(m.decks_overview_locked_reason_loan());
  }
  if (entry.lockedReserved > 0) {
    reasons.push(m.decks_overview_locked_reason_trade());
  }
  if (entry.lockedExcluded > 0) {
    reasons.push(m.decks_overview_locked_reason_excluded());
  }
  if (reasons.length <= 1) {
    const reason = reasons[0] ?? m.decks_overview_locked_reason_generic();
    return m.decks_overview_locked({ count, reason });
  }
  const last = reasons.at(-1) ?? "";
  const rest = reasons.slice(0, -1).join(", ");
  return m.decks_overview_locked_multi({ count, rest, last });
}

function claimShare(
  totals: ReadonlyMap<string, number>,
  claimed: Map<string, number>,
  cardId: string,
  wanted: number,
): number {
  const already = claimed.get(cardId) ?? 0;
  const taken = Math.min(wanted, Math.max(0, (totals.get(cardId) ?? 0) - already));
  claimed.set(cardId, already + taken);
  return taken;
}

const REQUIRED_ZONE_SET: ReadonlySet<DeckZone> = new Set(REQUIRED_ZONES);

/** A card can sit in one zone as several entries, one per printing. */
function mergeZoneEntries(first: CardOwnership, next: CardOwnership): CardOwnership {
  return {
    ...first,
    needed: first.needed + next.needed,
    owned: first.owned + next.owned,
    shortfall: first.shortfall + next.shortfall,
    unowned: first.unowned + next.unowned,
    locked: first.locked + next.locked,
    lockedLoaned: first.lockedLoaned + next.lockedLoaned,
    lockedReserved: first.lockedReserved + next.lockedReserved,
    lockedExcluded: first.lockedExcluded + next.lockedExcluded,
    borrowed: first.borrowed + next.borrowed,
    borrowedBefore: Math.min(first.borrowedBefore, next.borrowedBefore),
    incoming: first.incoming + next.incoming,
  };
}

export function computeDeckOwnership(
  deckCards: DeckBuilderCard[],
  allPrintings: Printing[],
  ownedCountByPrinting: Record<string, number> | undefined,
  marketplace: Marketplace,
  prices: PriceLookup,
  languageOrder: readonly string[],
  lockedCountByPrinting?: Record<string, number>,
  borrowedCountByPrinting?: Record<string, number>,
  lockedReasonCountByPrinting?: {
    loaned: Record<string, number>;
    reserved: Record<string, number>;
    excluded: Record<string, number>;
  },
  incomingCountByPrinting?: Record<string, number>,
): DeckOwnershipData {
  // Intentionally NOT `"use memo"`: wrapping this in a compiler cache check
  // shifts every later memoCache slot in the parent fiber, causing "previous
  // cache allocated with size X but size Y was requested" warnings.

  const printingsByCardId = Map.groupBy(allPrintings, (printing) => printing.cardId);

  const ownedByCardId = ownedCountByPrinting
    ? ownedTotalsByCard(allPrintings, ownedCountByPrinting)
    : new Map<string, number>();

  const lockedByCardId = lockedCountByPrinting
    ? ownedTotalsByCard(allPrintings, lockedCountByPrinting)
    : new Map<string, number>();

  const borrowedByCardId = borrowedCountByPrinting
    ? ownedTotalsByCard(allPrintings, borrowedCountByPrinting)
    : new Map<string, number>();

  const incomingByCardId = incomingCountByPrinting
    ? ownedTotalsByCard(allPrintings, incomingCountByPrinting)
    : new Map<string, number>();

  const loanedByCardId = lockedReasonCountByPrinting?.loaned
    ? ownedTotalsByCard(allPrintings, lockedReasonCountByPrinting.loaned)
    : new Map<string, number>();

  const reservedByCardId = lockedReasonCountByPrinting?.reserved
    ? ownedTotalsByCard(allPrintings, lockedReasonCountByPrinting.reserved)
    : new Map<string, number>();

  const excludedByCardId = lockedReasonCountByPrinting?.excluded
    ? ownedTotalsByCard(allPrintings, lockedReasonCountByPrinting.excluded)
    : new Map<string, number>();

  // Claims are tracked per zone in iteration order; locked copies use a separate tracker.
  const claimedByCardId = new Map<string, number>();
  const claimedLockedByCardId = new Map<string, number>();
  const claimedBorrowedByCardId = new Map<string, number>();
  const claimedIncomingByCardId = new Map<string, number>();
  const claimedLoanedByCardId = new Map<string, number>();
  const claimedReservedByCardId = new Map<string, number>();
  const claimedExcludedByCardId = new Map<string, number>();

  const byCardZone = new Map<string, CardOwnership>();
  const byDeckEntry = new Map<string, CardOwnership>();
  const ownedPrintingByCardId = new Map<string, OwnershipPrinting>();
  const missingCards: CardOwnership[] = [];
  let totalNeeded = 0;
  let totalOwned = 0;
  let requiredZoneNeeded = 0;
  let requiredZoneOwned = 0;
  let totalLocked = 0;
  let totalBorrowed = 0;
  let totalIncoming = 0;
  let missingCount = 0;
  let requiredZoneMissing = 0;
  let sideboardMissing = 0;
  let hasPrices = false;
  let deckValue = 0;
  let asDisplayedValue = 0;
  let mainValue = 0;
  let sideboardValue = 0;
  let missingValue = 0;
  let missingAsDisplayedValue = 0;
  let unpricedCount = 0;
  let missingUnpricedCount = 0;

  const valued: {
    zone: DeckZone;
    cardId: string;
    quantity: number;
    unowned: number;
    valuePerCopy: number | undefined;
    valuePrintingId: string | undefined;
    displayPrice: number | undefined;
    displayPrintingId: string | undefined;
  }[] = [];

  // Overflow rows must be processed after every other zone.
  const orderedCards = deckCards.toSorted(
    (left, right) => Number(isCountedZone(right.zone)) - Number(isCountedZone(left.zone)),
  );

  // A row pinned to a printing takes its own owned copies first; the rest go out in row order.
  const ownOwnedByRow = new Map<string, number>();
  const ownClaimedByPrinting = new Map<string, number>();
  for (const card of orderedCards) {
    if (!card.preferredPrintingId || !ownedCountByPrinting || !isCountedZone(card.zone)) {
      continue;
    }
    const printingKey = `${card.cardId}:${card.preferredPrintingId}`;
    const claimed = ownClaimedByPrinting.get(printingKey) ?? 0;
    const own = Math.min(
      card.quantity,
      Math.max(0, (ownedCountByPrinting[card.preferredPrintingId] ?? 0) - claimed),
    );
    ownOwnedByRow.set(deckCardKey(card), own);
    ownClaimedByPrinting.set(printingKey, claimed + own);
    claimedByCardId.set(card.cardId, (claimedByCardId.get(card.cardId) ?? 0) + own);
  }

  for (const card of orderedCards) {
    const counted = isCountedZone(card.zone);
    const totalOwnedForCard = ownedByCardId.get(card.cardId) ?? 0;
    const ownOwned = ownOwnedByRow.get(deckCardKey(card)) ?? 0;
    const alreadyClaimed = claimedByCardId.get(card.cardId) ?? 0;
    const availableForZone = Math.max(0, totalOwnedForCard - alreadyClaimed);
    const ownedInZone = ownOwned + Math.min(card.quantity - ownOwned, availableForZone);

    claimedByCardId.set(card.cardId, alreadyClaimed + ownedInZone - ownOwned);

    const totalBorrowedForCard = borrowedByCardId.get(card.cardId) ?? 0;
    const alreadyClaimedBorrowed = claimedBorrowedByCardId.get(card.cardId) ?? 0;
    const borrowedAvailableForZone = Math.max(0, totalBorrowedForCard - alreadyClaimedBorrowed);
    const borrowedInZone = Math.min(card.quantity - ownedInZone, borrowedAvailableForZone);
    claimedBorrowedByCardId.set(card.cardId, alreadyClaimedBorrowed + borrowedInZone);

    const shortfall = card.quantity - ownedInZone - borrowedInZone;

    // Capped at the remaining shortfall.
    const totalLockedForCard = lockedByCardId.get(card.cardId) ?? 0;
    const alreadyClaimedLocked = claimedLockedByCardId.get(card.cardId) ?? 0;
    const lockedAvailableForZone = Math.max(0, totalLockedForCard - alreadyClaimedLocked);
    const lockedInZone = Math.min(shortfall, lockedAvailableForZone);
    claimedLockedByCardId.set(card.cardId, alreadyClaimedLocked + lockedInZone);
    const loanedInZone = claimShare(
      loanedByCardId,
      claimedLoanedByCardId,
      card.cardId,
      lockedInZone,
    );
    const reservedInZone = claimShare(
      reservedByCardId,
      claimedReservedByCardId,
      card.cardId,
      lockedInZone - loanedInZone,
    );
    const excludedInZone = claimShare(
      excludedByCardId,
      claimedExcludedByCardId,
      card.cardId,
      lockedInZone - loanedInZone - reservedInZone,
    );

    // Locked and incoming are disjoint physical cards: incoming caps against
    // what `locked` hasn't already claimed.
    const totalIncomingForCard = incomingByCardId.get(card.cardId) ?? 0;
    const alreadyClaimedIncoming = claimedIncomingByCardId.get(card.cardId) ?? 0;
    const incomingAvailableForZone = Math.max(0, totalIncomingForCard - alreadyClaimedIncoming);
    const incomingInZone = Math.min(shortfall - lockedInZone, incomingAvailableForZone);
    claimedIncomingByCardId.set(card.cardId, alreadyClaimedIncoming + incomingInZone);

    // Mirrors `usePreferredPrinting`: explicit pin first, then
    // language-preference canonical fallback.
    const candidates = printingsByCardId.get(card.cardId) ?? [];

    if (!ownedPrintingByCardId.has(card.cardId) && ownedCountByPrinting) {
      const ownedCandidates = candidates.filter(
        (candidate) => (ownedCountByPrinting[candidate.printingId] ?? 0) > 0,
      );
      const bestOwned = preferredPrinting(ownedCandidates, languageOrder);
      if (bestOwned) {
        ownedPrintingByCardId.set(card.cardId, toOwnershipPrinting(bestOwned));
      }
    }

    let resolvedPrinting: Printing | undefined;
    if (card.preferredPrintingId) {
      resolvedPrinting = candidates.find((p) => p.printingId === card.preferredPrintingId);
    }
    if (!resolvedPrinting) {
      resolvedPrinting = preferredPrinting(candidates, languageOrder);
    }

    const displayPrice = resolvedPrinting
      ? prices.get(resolvedPrinting.printingId, marketplace)
      : undefined;
    const displayPrinting = resolvedPrinting ? toOwnershipPrinting(resolvedPrinting) : undefined;

    const cheapest = cheapestPricedPrinting(candidates, prices, marketplace, languageOrder);
    const cheapestPrice = cheapest?.price;
    const cheapestResolved = cheapest?.printing;
    const cheapestPrinting = cheapestResolved ? toOwnershipPrinting(cheapestResolved) : undefined;

    const entry: CardOwnership = {
      cardId: card.cardId,
      cardName: card.cardName,
      cardSlug: resolvedPrinting?.card.slug,
      displayName: legendDisplayName({
        name: card.cardName,
        types: card.cardTypes,
        tags: card.tags,
      }),
      zone: card.zone,
      needed: card.quantity,
      owned: ownedInZone,
      shortfall,
      unowned: shortfall - lockedInZone,
      locked: lockedInZone,
      lockedLoaned: loanedInZone,
      lockedReserved: reservedInZone,
      lockedExcluded: excludedInZone,
      borrowed: borrowedInZone,
      borrowedBefore: alreadyClaimedBorrowed,
      incoming: incomingInZone,
      displayPrice,
      displayPrinting,
      cheapestPrice,
      cheapestPrinting,
    };

    const zoneKey = `${card.cardId}:${card.zone}`;
    const sameZone = byCardZone.get(zoneKey);
    byCardZone.set(zoneKey, sameZone ? mergeZoneEntries(sameZone, entry) : entry);
    byDeckEntry.set(deckCardKey(card), entry);

    if (!counted) {
      continue;
    }

    totalNeeded += card.quantity;
    totalOwned += ownedInZone;
    totalLocked += lockedInZone;
    totalBorrowed += borrowedInZone;
    totalIncoming += incomingInZone;
    if (REQUIRED_ZONE_SET.has(card.zone)) {
      requiredZoneNeeded += card.quantity;
      requiredZoneOwned += ownedInZone;
    }

    if (entry.unowned > 0) {
      missingCount += entry.unowned;
      if (REQUIRED_ZONE_SET.has(card.zone)) {
        requiredZoneMissing += entry.unowned;
      } else {
        sideboardMissing += entry.unowned;
      }
      missingCards.push(entry);
    }

    valued.push({
      zone: card.zone,
      cardId: card.cardId,
      quantity: card.quantity,
      unowned: entry.unowned,
      valuePerCopy: cheapestPrice ?? displayPrice,
      valuePrintingId:
        cheapestPrice === undefined ? resolvedPrinting?.printingId : cheapestResolved?.printingId,
      displayPrice,
      displayPrintingId: resolvedPrinting?.printingId,
    });
  }

  const priced = (
    rows: typeof valued,
    printingOf: (row: (typeof valued)[number]) => string | undefined,
    amountOf: (row: (typeof valued)[number]) => number,
  ) =>
    coveredByPairPartner(
      rows.map((row) => ({
        cardId: row.cardId,
        printingId: printingOf(row),
        amount: amountOf(row),
      })),
    );
  const valueCovered = priced(
    valued,
    (row) => row.valuePrintingId,
    (row) => row.quantity,
  );
  const missingCovered = priced(
    valued,
    (row) => row.valuePrintingId,
    (row) => row.unowned,
  );
  const displayCovered = priced(
    valued,
    (row) => row.displayPrintingId,
    (row) => row.quantity,
  );
  const displayMissingCovered = priced(
    valued,
    (row) => row.displayPrintingId,
    (row) => row.unowned,
  );
  valued.forEach((row, index) => {
    const { valuePerCopy, displayPrice } = row;
    if (valuePerCopy === undefined) {
      unpricedCount += row.quantity;
      missingUnpricedCount += row.unowned;
    } else {
      hasPrices = true;
      const value = valueCovered[index] ? 0 : valuePerCopy * row.quantity;
      const missing = missingCovered[index] ? 0 : valuePerCopy * row.unowned;
      deckValue += value;
      if (row.zone === WellKnown.deckZone.SIDEBOARD) {
        sideboardValue += value;
      } else {
        mainValue += value;
      }
      missingValue += missing;
    }
    if (displayPrice !== undefined) {
      hasPrices = true;
      asDisplayedValue += displayCovered[index] ? 0 : displayPrice * row.quantity;
      missingAsDisplayedValue += displayMissingCovered[index] ? 0 : displayPrice * row.unowned;
    }
  });

  return {
    byCardZone,
    byDeckEntry,
    totalNeeded,
    totalOwned,
    requiredZoneNeeded,
    requiredZoneOwned,
    ownedPrintingByCardId,
    totalLocked,
    totalBorrowed,
    totalIncoming,
    missingCount,
    requiredZoneMissing,
    sideboardMissing,
    deckValue: hasPrices ? deckValue : undefined,
    mainValue: hasPrices ? mainValue : undefined,
    sideboardValue: hasPrices ? sideboardValue : undefined,
    asDisplayedValue: hasPrices ? asDisplayedValue : undefined,
    missingValue: hasPrices ? missingValue : undefined,
    missingAsDisplayedValue: hasPrices ? missingAsDisplayedValue : undefined,
    unpricedCount,
    missingUnpricedCount,
    missingCards,
  };
}

export function useDeckOwnership(
  deckCards: DeckBuilderCard[],
  allPrintings: Printing[],
  ownedCountByPrinting: Record<string, number> | undefined,
  marketplace: Marketplace,
  lockedCountByPrinting?: Record<string, number>,
  borrowedCountByPrinting?: Record<string, number>,
  lockedReasonCountByPrinting?: {
    loaned: Record<string, number>;
    reserved: Record<string, number>;
    excluded: Record<string, number>;
  },
  incomingCountByPrinting?: Record<string, number>,
): DeckOwnershipData | undefined {
  const prices = usePrices();
  const languageOrder = useEffectiveLanguageOrder();
  if (!ownedCountByPrinting) {
    return undefined;
  }
  return computeDeckOwnership(
    deckCards,
    allPrintings,
    ownedCountByPrinting,
    marketplace,
    prices,
    languageOrder,
    lockedCountByPrinting,
    borrowedCountByPrinting,
    lockedReasonCountByPrinting,
    incomingCountByPrinting,
  );
}

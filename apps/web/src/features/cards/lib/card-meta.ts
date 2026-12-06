import type { CardNameParts } from "@openrift/shared/card-name";
import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import { cardTextPlain, truncateAtWord } from "@openrift/shared/card-text";
import { enumLabel } from "@openrift/shared/enum-label";
import type { LabelMap } from "@openrift/shared/enum-label";
import { imageUrl } from "@openrift/shared/image-url";
import { preferredPrinting } from "@openrift/shared/printing-select";
import type { CardDetailResponse } from "@openrift/shared/types/api/catalog";
import type { Currency } from "@openrift/shared/types/api/trade-preferences";
import type { Printing, PrintingPairedSide } from "@openrift/shared/types/catalog";

import { formatterForCurrency } from "@/lib/format";

type MetaPrinting = Pick<
  Printing,
  "printingId" | "side" | "slug" | "language" | "canonicalRank" | "images" | "printedRulesText"
>;

const META_DESCRIPTION_LIMIT = 155;

/** Per-marketplace price aggregate precomputed by the card-detail loader for SSR meta tags. */
export interface CardMarketplaceOffer {
  seller: string;
  currency: Currency;
  priceLow: number;
  priceHigh: number;
  offerCount: number;
}

/**
 * Uses the first offer in the loader's marketplace order, since
 * cross-currency minimums aren't comparable.
 */
export function buildCardPriceLine(offers: readonly CardMarketplaceOffer[]): string | null {
  const offer = offers[0];
  if (!offer) {
    return null;
  }
  return `Prices from ${formatterForCurrency(offer.currency)(offer.priceLow)} (${offer.seller}).`;
}

/**
 * Mirrors the page component's own preferredPrinting call, so the SSR
 * og:image/description matches what a fresh visitor lands on.
 */
export function pickCardMetaPrinting<T extends MetaPrinting>(
  printings: readonly T[],
  languageOrder: readonly string[],
): T | undefined {
  if (printings.length === 0) {
    return undefined;
  }
  return preferredPrinting(printings, languageOrder) ?? printings[0];
}

// A `?printingId=` that exists on the card wins; otherwise (or if it
// belongs to a different card) falls back to the language-preferred printing.
/**
 * `printingRef` is the permalink slug from the path, or the uuid the older
 * `?printingId=` links still carry.
 */
/** `side` picks between the sides of a printing that shows the card on both. */
export function resolveCardMetaPrinting<T extends MetaPrinting>(
  printings: readonly T[],
  printingRef: string | undefined,
  languageOrder: readonly string[],
  side?: 1 | 2,
): T | undefined {
  const linked = printingRef
    ? printings.filter(
        (printing) => printing.slug === printingRef || printing.printingId === printingRef,
      )
    : [];
  return (
    linked.find((printing) => printing.side === (side ?? 1)) ??
    linked[0] ??
    pickCardMetaPrinting(printings, languageOrder)
  );
}

export function buildCardMetaDescription(
  card: CardDetailResponse["card"],
  printing: Pick<MetaPrinting, "printedRulesText"> | undefined,
  labels: { domains: LabelMap; cardTypes: LabelMap },
  offers?: readonly CardMarketplaceOffer[],
): string {
  const parts: string[] = [];

  const domainLabels =
    card.domains.length > 0
      ? card.domains.map((slug) => enumLabel(labels.domains, slug)).join("/")
      : null;
  const typeLabel = card.types.map((slug) => enumLabel(labels.cardTypes, slug)).join(" ");
  const typeLine = domainLabels ? `${domainLabels} ${typeLabel}` : typeLabel;
  parts.push(`${legendDisplayName(card)} is a ${typeLine} card from Riftbound.`);

  const priceLine = offers ? buildCardPriceLine(offers) : null;
  if (priceLine) {
    parts.push(priceLine);
  }

  const rulesText = printing?.printedRulesText;
  if (rulesText) {
    const plain = cardTextPlain(rulesText);
    if (plain.length > 0) {
      parts.push(truncateAtWord(plain, META_DESCRIPTION_LIMIT - parts.join(" ").length - 1));
    }
  }

  return parts.join(" ");
}

export function frontImageId(
  printing: { images: readonly { imageId: string }[] } | undefined,
): string | null {
  return printing?.images[0]?.imageId ?? null;
}

export interface PrintingArt {
  imageId: string | null;
  landscape: boolean;
}

export function printingName(
  printing: { printedName?: string | null },
  card: CardNameParts,
): string {
  return printing.printedName && printing.printedName !== card.name
    ? printing.printedName
    : legendDisplayName(card);
}

export function pairedSideName(
  other: Pick<PrintingPairedSide, "cardName" | "printedName">,
): string {
  return other.printedName ?? other.cardName;
}

/** A double-sided printing is named by both of its cards, side 1 first. */
export function printingDisplayName(
  printing: Pick<Printing, "card" | "side" | "pairedSide">,
): string {
  const name = legendDisplayName(printing.card);
  if (!printing.pairedSide) {
    return name;
  }
  return printing.side === 2
    ? `${printing.pairedSide.cardName} // ${name}`
    : `${name} // ${printing.pairedSide.cardName}`;
}

export function printingArt(printing: Printing | undefined): PrintingArt {
  return {
    imageId: frontImageId(printing),
    landscape: printing !== undefined && getOrientation(printing.card.types) === "landscape",
  };
}

export function getCardFrontImageFullUrl(
  printing: Pick<MetaPrinting, "images"> | undefined,
): string | undefined {
  const id = frontImageId(printing);
  return id ? imageUrl(id, "full") : undefined;
}

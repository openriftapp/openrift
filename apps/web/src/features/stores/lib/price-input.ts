import { STORE_CARD_PRICE_MAX_CENTS } from "@openrift/shared/contracts/store-cards";

const PRICE = /^\d+(?:[.,]\d{1,2})?$/u;

/** Null for a blank field, undefined for text that is no price. Takes a comma or a point. */
export function parsePriceInput(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") {
    return null;
  }
  if (!PRICE.test(trimmed)) {
    return undefined;
  }
  const cents = Math.round(Number(trimmed.replace(",", ".")) * 100);
  return cents >= 1 && cents <= STORE_CARD_PRICE_MAX_CENTS ? cents : undefined;
}

export function priceInputText(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

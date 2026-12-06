const TBA_CODE = "TBA";

/** Placeholder set for a printing whose set is not known yet. */
export const TBA_SET_SLUG = "TBA";

export function isTbaCode(code: string): boolean {
  return code.split("-")[1] === TBA_CODE;
}

/**
 * `uq_printings_variant` has no `card_id`, so a code without the card slug
 * collides across cards. Only the public code stays card-agnostic.
 */
export function tbaShortCode(setSlug: string, cardSlug: string): string {
  return `${setSlug}-${TBA_CODE}-${cardSlug}`;
}

export function tbaPublicCode(setSlug: string): string {
  return `${setSlug}-${TBA_CODE}`;
}

/** A code as typed, spelled the way the catalog stores it: parts joined by hyphens, no spaces. */
export function normalizePrintedCode(code: string): string {
  return code
    .trim()
    .replaceAll(/\s*(?<sep>[/-])\s*/gu, "$<sep>")
    .replaceAll(/\s+/gu, "-");
}

export function shortCodeFromPublicCode(publicCode: unknown): string | null {
  if (typeof publicCode !== "string") {
    return null;
  }
  const [set, number] = publicCode.split("/")[0]?.split("-") ?? [];
  if (set === undefined || set.length === 0) {
    return null;
  }
  return number === undefined || number.length === 0 ? set : `${set}-${number}`;
}

export function setSlugFromShortCode(shortCode: unknown): string | null {
  if (typeof shortCode !== "string") {
    return null;
  }
  const prefix = shortCode.split("-")[0]?.trim() ?? "";
  return prefix.length > 0 ? prefix : null;
}

export function formatPrintingCode(publicCode: string): string {
  return isTbaCode(publicCode) ? "Code TBA" : publicCode;
}

export function extractCardIdFromShortCode(shortCode: string): string {
  return shortCode.replace(/(?<=\d)[a-z*]+$/u, "");
}

export function formatShortCodesArray(ids: string[]): string[] {
  if (ids.length === 0) {
    return [];
  }
  const counts = new Map<string, number>();
  for (const id of ids) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()].map(([id, n]) => (n > 1 ? `${id} ×${n}` : id));
}

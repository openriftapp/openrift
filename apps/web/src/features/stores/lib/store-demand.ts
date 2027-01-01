import type { StoreDemandCard } from "@openrift/shared/types/api/store-demand";
import type { Printing } from "@openrift/shared/types/catalog";

export type DemandOrder = "players" | "newest";

/** The server sends the cards that most players want first. */
export function inOrder(rows: readonly StoreDemandCard[], order: DemandOrder): StoreDemandCard[] {
  return order === "players"
    ? [...rows]
    : rows.toSorted((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""));
}

/** Each version of the card once, the ones players asked for by name first. */
export function versionChoices(
  card: Pick<StoreDemandCard, "versions">,
  printings: readonly Printing[],
): Printing[] {
  const rank = new Map(card.versions.map(({ printingId }, index) => [printingId, index]));
  const last = card.versions.length;
  return [
    ...new Map(printings.map((printing) => [printing.printingId, printing])).values(),
  ].toSorted((a, b) => (rank.get(a.printingId) ?? last) - (rank.get(b.printingId) ?? last));
}

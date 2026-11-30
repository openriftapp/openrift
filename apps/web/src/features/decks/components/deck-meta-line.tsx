import { centsToDollars } from "@openrift/shared/money";
import type { DeckListItemResponse } from "@openrift/shared/types/api/deck";
import { Fragment } from "react";

import { useBoxedDecks } from "@/features/decks/hooks/use-boxed-decks";
import type { DeckFamilyEntry } from "@/features/decks/lib/deck-family";
import { deckMetaParts } from "@/features/decks/lib/deck-meta";
import { formatterForMarketplace } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDisplayStore } from "@/stores/display-store";

const WARN_CLASS = "text-warning";

export function DeckMetaLine({
  item,
  family,
  className,
}: {
  item: DeckListItemResponse;
  family?: DeckFamilyEntry;
  className?: string;
}) {
  const marketplaceOrder = useDisplayStore((state) => state.marketplaceOrder);
  const priceFormatter = formatterForMarketplace(marketplaceOrder[0]);
  const boxed = useBoxedDecks(item.deck, family);
  const parts = deckMetaParts(item, (cents) => priceFormatter(centsToDollars(cents)), boxed);

  const date = parts.find((part) => part.key === "updated");
  const boxPart = parts.find((part) => part.key === "box");
  const stats = parts.filter(
    (part) => part.key !== "updated" && part.key !== "box" && part.text !== null,
  );

  return (
    <div
      className={cn(
        "text-muted-foreground flex flex-wrap items-baseline gap-x-3 text-xs",
        className,
      )}
    >
      <span className="whitespace-nowrap">
        {stats.map((part, index) => (
          <Fragment key={part.key}>
            {index > 0 && (
              <span className="px-1" aria-hidden="true">
                ·
              </span>
            )}
            <span title={part.title} className={cn(part.warn && WARN_CLASS)}>
              {part.text}
            </span>
          </Fragment>
        ))}
      </span>
      {boxPart?.text && (
        <span title={boxPart.title} className="min-w-0 truncate">
          {boxPart.text}
        </span>
      )}
      {date && (
        <span title={date.title} className="whitespace-nowrap">
          {date.inlineText ?? date.text}
        </span>
      )}
    </div>
  );
}

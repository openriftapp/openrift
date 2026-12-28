import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { OwnedVariantBreakdown } from "@/features/cards/components/owned-variant-breakdown";
import { PlaceListHeader } from "@/features/cards/components/place-count-list";
import { useCards } from "@/features/cards/hooks/use-cards";
import type { VariantCollectionBreakdownEntry } from "@/features/collections/hooks/use-owned-count";
import {
  useOwnedCollectionsByVariants,
  useProxyCollectionsByVariants,
} from "@/features/collections/hooks/use-owned-count";
import { m } from "@/paraglide/messages.js";

function countCopies(variants: readonly VariantCollectionBreakdownEntry[]): number {
  let total = 0;
  for (const variant of variants) {
    for (const entry of variant.collections) {
      total += entry.count;
    }
  }
  return total;
}

/**
 * Popover body only: its live query reads the whole copies collection, so it
 * must mount when the popover opens, never once per row.
 */
export function OwnedCardBreakdown({
  cardId,
  withProxies = false,
}: {
  cardId: string;
  withProxies?: boolean;
}) {
  const { printingsByCardId } = useCards();
  const siblings = printingsByCardId.get(cardId) ?? [];
  const { data: breakdown } = useOwnedCollectionsByVariants(siblings, true);
  const { data: proxies } = useProxyCollectionsByVariants(siblings, withProxies);

  if (breakdown === undefined || (withProxies && proxies === undefined)) {
    return (
      <p className="text-muted-foreground px-3 py-2.5 text-sm">{m.trades_counting_copies()}</p>
    );
  }

  const proxyList = proxies !== undefined && proxies.length > 0 && (
    <>
      <PlaceListHeader title={m.decks_overview_proxy_count({ count: countCopies(proxies) })} />
      <OwnedVariantBreakdown variants={proxies} />
    </>
  );
  if (breakdown.length === 0 && proxyList) {
    return proxyList;
  }

  return (
    <>
      <PlaceListHeader
        title={m.trades_in_your_collections()}
        aside={
          <span className="text-muted-foreground/70 text-2xs tabular-nums">
            {m.trades_total_count({ count: countCopies(breakdown) })}
          </span>
        }
      />
      {breakdown.length === 0 ? (
        // Copies in a group collection belong to the group, never to the viewer.
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{m.trades_none_in_your_collections()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <OwnedVariantBreakdown variants={breakdown} />
      )}
      {proxyList}
    </>
  );
}

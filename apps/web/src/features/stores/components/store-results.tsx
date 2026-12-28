import type { StoreSearchResult } from "@openrift/shared/types/api/store";
import { CatchBoundary, Link } from "@tanstack/react-router";
import { lazy, Suspense, useRef, useState } from "react";

import { Empty, EmptyDescription } from "@/components/ui/empty";
import { RowList, RowListItem, RowListLink } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDistance, nextEventLine } from "@/features/stores/lib/store-format";
import type { Position } from "@/features/stores/lib/store-management-queries";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

const StoreMap = lazy(() => import("@/features/stores/components/store-map"));

export function StoreResults({
  items,
  isError,
  visitor,
  emptyText,
}: {
  items: readonly StoreSearchResult[] | undefined;
  isError: boolean;
  visitor: Position | null;
  emptyText: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [selected, setSelected] = useState<string | null>(null);

  if (isError) {
    return <p className="text-muted-foreground">{m.stores_search_failed()}</p>;
  }
  if (items === undefined) {
    return <Skeleton className="h-80 w-full" />;
  }
  if (items.length === 0) {
    return (
      <Empty>
        <EmptyDescription>{emptyText}</EmptyDescription>
      </Empty>
    );
  }

  function select(slug: string) {
    setSelected(slug);
    listRef.current
      ?.querySelector(`[data-store="${slug}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  return (
    <div className="flex flex-col gap-5">
      {items.some((store) => store.position !== null) && (
        <CatchBoundary getResetKey={() => "map"} errorComponent={() => null}>
          <Suspense fallback={<Skeleton className="h-80 w-full" />}>
            <StoreMap
              stores={items}
              visitor={visitor}
              label={m.stores_map_label()}
              onSelect={select}
            />
          </Suspense>
        </CatchBoundary>
      )}
      <RowList ref={listRef}>
        {items.map((store) => (
          <RowListItem key={store.slug} data-store={store.slug}>
            <RowListLink
              className={cn("justify-between", store.slug === selected && "bg-muted")}
              render={<Link to="/stores/$slug" params={{ slug: store.slug }} />}
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">{store.name}</span>
                <span className="text-muted-foreground text-sm">{store.address}</span>
                <span
                  className={cn("text-sm", store.nextEvent === null && "text-muted-foreground")}
                >
                  {store.nextEvent === null
                    ? m.stores_result_no_event()
                    : nextEventLine(store.nextEvent)}
                </span>
              </span>
              {store.distanceKm !== null && (
                <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
                  {formatDistance(store.distanceKm)}
                </span>
              )}
            </RowListLink>
          </RowListItem>
        ))}
      </RowList>
    </div>
  );
}

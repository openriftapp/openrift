import { Suspense } from "react";
import type { ReactNode } from "react";

import { PreferredPrice } from "@/features/cards/components/preferred-price";
import { useOwnedCountsForPrintings } from "@/features/collections/hooks/use-owned-count";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUserId } from "@/hooks/use-session";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CellStats {
  owned?: Record<string, number>;
  price: (printingId: string) => ReactNode;
}

/**
 * Renders `children` without stats until prices and owned counts load.
 * They have no server snapshot, so they only join after hydration.
 */
export function WithPrintingStats({
  printingIds,
  children,
}: {
  printingIds: string[];
  children: (stats?: CellStats) => ReactNode;
}) {
  const hydrated = useHydrated();
  if (!hydrated) {
    return children();
  }
  return (
    <Suspense fallback={children()}>
      <LiveStats printingIds={printingIds}>{children}</LiveStats>
    </Suspense>
  );
}

function LiveStats({
  printingIds,
  children,
}: {
  printingIds: string[];
  children: (stats: CellStats) => ReactNode;
}) {
  const userId = useUserId();
  const { data: owned } = useOwnedCountsForPrintings(printingIds, Boolean(userId));

  const price = (printingId: string) => (
    <PreferredPrice
      printingId={printingId}
      placeholder={<span className="text-muted-foreground/60">{formatPrice()}</span>}
    />
  );

  return children({ owned: owned?.totals, price });
}

export function OwnedPill({ count = 0, floating }: { count?: number; floating?: boolean }) {
  if (count === 0) {
    return null;
  }
  return (
    <span
      className={cn(
        "bg-foreground text-background ring-card text-2xs flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 font-semibold tabular-nums ring-2",
        floating && "absolute -top-1.5 -right-1.5",
      )}
    >
      ×{count}
    </span>
  );
}

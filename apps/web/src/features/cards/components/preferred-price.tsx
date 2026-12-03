import { marketplaceLabel } from "@openrift/shared/marketplace";
import type { ReactNode } from "react";

import { usePrices } from "@/features/cards/hooks/use-prices";
import { formatterForMarketplace, priceColorClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useDisplayStore } from "@/stores/display-store";

export function PreferredPrice({
  printingId,
  placeholder = null,
  className,
}: {
  printingId: string;
  placeholder?: ReactNode;
  className?: string;
}) {
  const marketplaceOrder = useDisplayStore((s) => s.marketplaceOrder);
  const prices = usePrices();
  const marketplace = marketplaceOrder.find(
    (candidate) => prices.get(printingId, candidate) !== undefined,
  );
  const value = marketplace === undefined ? undefined : prices.get(printingId, marketplace);
  if (marketplace === undefined || value === undefined) {
    return placeholder;
  }
  return (
    <span className={cn(priceColorClass(value), className)} title={marketplaceLabel(marketplace)}>
      {formatterForMarketplace(marketplace)(value)}
    </span>
  );
}

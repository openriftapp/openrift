import { enumLabel } from "@openrift/shared/enum-label";

import { SegmentedBar } from "@/components/ui/segmented-bar";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useEnumOrders } from "@/hooks/use-enums";
import { getDomainColor } from "@/lib/domain";
import { cn } from "@/lib/utils";

export function DeckDomainBar({
  distribution,
  interactive = true,
  className,
}: {
  distribution: readonly { domain: string; count: number }[];
  interactive?: boolean;
  className?: string;
}) {
  const { orders, labels } = useEnumOrders();
  const domainColors = useDomainColors();

  const orderIndex = new Map(orders.domains.map((domain, index) => [domain, index]));
  const segments = distribution
    .toSorted(
      (first, second) =>
        (orderIndex.get(first.domain) ?? 99) - (orderIndex.get(second.domain) ?? 99),
    )
    .map((entry) => ({
      key: entry.domain,
      value: entry.count,
      color: getDomainColor(entry.domain, domainColors),
      label: interactive ? `${enumLabel(labels.domains, entry.domain)}: ${entry.count}` : undefined,
    }));

  return (
    <SegmentedBar
      segments={segments}
      tooltips={interactive}
      aria-hidden={interactive ? undefined : true}
      className={cn("h-1.5", className)}
    />
  );
}

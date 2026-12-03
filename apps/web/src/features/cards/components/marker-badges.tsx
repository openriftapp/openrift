import type { Marker } from "@openrift/shared/types/catalog";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function MarkerBadges({
  markers,
  truncate = false,
  className,
}: {
  markers: readonly Marker[];
  truncate?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex gap-1",
        truncate ? "min-w-0 shrink items-center" : "flex-wrap",
        className,
      )}
    >
      {markers.map((marker) => (
        <Badge
          key={marker.id}
          variant="secondary"
          title={marker.description ?? (truncate ? marker.label : undefined)}
          className={cn(truncate && "min-w-0 shrink")}
        >
          {truncate ? <span className="truncate">{marker.label}</span> : marker.label}
        </Badge>
      ))}
    </span>
  );
}

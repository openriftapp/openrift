import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function CardGridSkeleton({
  count,
  gridClassName,
  padded = false,
}: {
  count: number;
  gridClassName: string;
  padded?: boolean;
}) {
  return (
    <div className={cn("grid", gridClassName)}>
      {Array.from({ length: count }, (_, i) =>
        padded ? (
          <div key={i} className="p-1.5">
            <Skeleton className="aspect-card rounded-lg" />
          </div>
        ) : (
          <Skeleton key={i} className="aspect-card rounded-lg" />
        ),
      )}
    </div>
  );
}

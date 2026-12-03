import { Skeleton } from "@/components/ui/skeleton";
import type { PageWidth } from "@/lib/utils";
import { cn, PAGE_PADDING, PAGE_WIDTH } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

export function RoutePending({
  width = "full",
  bodyClassName,
  className,
}: {
  width?: PageWidth;
  bodyClassName?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label={m.common_loading()}
      className={cn(PAGE_PADDING, PAGE_WIDTH[width], "flex flex-col gap-4", className)}
    >
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-5 w-72 max-w-full" />
      <Skeleton className={cn("h-64 w-full", bodyClassName)} />
    </div>
  );
}

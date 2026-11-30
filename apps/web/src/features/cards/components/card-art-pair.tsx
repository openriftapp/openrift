import type { ReactNode } from "react";

import { CardArtThumb } from "@/features/cards/components/card-art-thumb";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { box: "h-10 w-11", card: "w-6.5 rounded-xs", second: "top-0.5 left-4", solo: "left-2" },
  md: { box: "h-15 w-16", card: "w-10 rounded-sm", second: "top-0.5 left-5.5", solo: "left-3" },
} as const;

/**
 * Two cards fanned from one corner, the way a legend and its champion sit on a
 * table. Without a second card the first tilts alone at the center.
 */
export function CardArtPair({
  first,
  second,
  size = "sm",
  domains,
  secondClassName,
  behind,
  children,
}: {
  first: string | null;
  second: string | null;
  size?: keyof typeof SIZES;
  domains?: string[];
  secondClassName?: string;
  behind?: ReactNode;
  children?: ReactNode;
}) {
  const spec = SIZES[size];
  return (
    <span className={cn("relative block shrink-0", spec.box)}>
      {behind}
      <CardArtThumb
        imageId={first}
        variant="120w"
        domains={domains}
        loading="lazy"
        className={cn(
          "absolute top-0 left-0 -rotate-6 shadow-sm",
          spec.card,
          second === null && cn(spec.solo, "-rotate-3"),
        )}
      />
      {second !== null && (
        <CardArtThumb
          imageId={second}
          variant="120w"
          domains={domains}
          loading="lazy"
          className={cn("absolute rotate-6 shadow-sm", spec.card, spec.second, secondClassName)}
        />
      )}
      {children}
    </span>
  );
}

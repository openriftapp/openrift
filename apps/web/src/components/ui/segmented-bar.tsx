import type { ComponentProps, CSSProperties, ReactNode } from "react";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// Hand-authored primitive (not shadcn-scaffolded).

interface SegmentedBarSegment {
  key: string;
  value: number;
  color?: string;
  className?: string;
  style?: CSSProperties;
  label?: string;
  children?: ReactNode;
}

/** Segments sized by their share of the summed values; one without `color` or `className` is a gap. */
function SegmentedBar({
  segments,
  tooltips = false,
  className,
  ...props
}: ComponentProps<"div"> & { segments: readonly SegmentedBarSegment[]; tooltips?: boolean }) {
  const shown = segments.filter((segment) => segment.value > 0);
  if (shown.length === 0) {
    return null;
  }

  const bar = (
    <div
      data-slot="segmented-bar"
      className={cn("flex h-2 w-full overflow-hidden rounded-full", className)}
      {...props}
    >
      {shown.map((segment) => {
        const segmentClass = cn(
          "h-full min-w-0",
          segment.children !== undefined && "flex items-center justify-center overflow-hidden",
          segment.className,
        );
        const segmentStyle: CSSProperties = {
          flexGrow: segment.value,
          flexBasis: 0,
          backgroundColor: segment.color,
          ...segment.style,
        };
        if (tooltips && segment.label !== undefined) {
          return (
            <Tooltip key={segment.key}>
              <TooltipTrigger
                render={<span role="img" aria-label={segment.label} />}
                className={segmentClass}
                style={segmentStyle}
              >
                {segment.children}
              </TooltipTrigger>
              <TooltipContent side="bottom">{segment.label}</TooltipContent>
            </Tooltip>
          );
        }
        return (
          <span
            key={segment.key}
            title={segment.label}
            className={segmentClass}
            style={segmentStyle}
          >
            {segment.children}
          </span>
        );
      })}
    </div>
  );
  return tooltips ? <TooltipProvider>{bar}</TooltipProvider> : bar;
}

export { SegmentedBar };
export type { SegmentedBarSegment };

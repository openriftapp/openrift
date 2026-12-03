import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// Hand-authored primitive (not shadcn-scaffolded).

function IndicatorDot({
  placement = "inline",
  className,
  ...props
}: ComponentProps<"span"> & { placement?: "inline" | "corner" }) {
  return (
    <span
      aria-hidden="true"
      data-slot="indicator-dot"
      className={cn(
        "bg-primary size-2 shrink-0 rounded-full",
        placement === "corner" && "ring-background absolute top-0.5 right-0.5 ring-2",
        className,
      )}
      {...props}
    />
  );
}

export { IndicatorDot };

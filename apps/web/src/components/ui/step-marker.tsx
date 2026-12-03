import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// Hand-authored primitive (not shadcn-scaffolded).

function StepMarker({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      data-slot="step-marker"
      className={cn(
        "bg-primary/10 text-primary flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { StepMarker };

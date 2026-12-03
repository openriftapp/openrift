import type { ReactNode } from "react";

import { Eyebrow } from "@/components/heading";
import { cn } from "@/lib/utils";

const NEW_PANE_CLASS = {
  success: "bg-card ring-success/40 ring-1",
  warning: "bg-card ring-warning/40 ring-1",
} as const;

const NEW_TITLE_CLASS = {
  success: "text-success",
  warning: "text-warning",
} as const;

export function DiffPaneFrame({
  title,
  tone,
  accent,
  className,
  children,
}: {
  title?: string;
  tone: "old" | "new";
  accent: "success" | "warning";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-lg px-3.5 py-3",
        tone === "old" ? "bg-muted/60" : NEW_PANE_CLASS[accent],
        className,
      )}
    >
      {title && (
        <Eyebrow
          as="p"
          className={cn(
            "text-xs",
            tone === "old" ? "text-muted-foreground" : NEW_TITLE_CLASS[accent],
          )}
        >
          {title}
        </Eyebrow>
      )}
      {children}
    </div>
  );
}

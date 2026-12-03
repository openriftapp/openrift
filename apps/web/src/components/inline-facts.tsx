import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface InlineFact {
  key: string;
  node: ReactNode;
}

export function InlineFacts({
  items,
  as: Element = "p",
  className,
}: {
  items: readonly InlineFact[];
  as?: "p" | "span" | "div";
  className?: string;
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <Element className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1", className)}>
      {items.map((item, index) => (
        <span key={item.key} className="flex items-baseline gap-2">
          {index > 0 && (
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
          )}
          {item.node}
        </span>
      ))}
    </Element>
  );
}

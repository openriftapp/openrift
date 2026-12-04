import type { ReactNode } from "react";

import { Code } from "@/components/ui/code";
import { RowListItem } from "@/components/ui/row-list";

export function ApiKeyListItem({
  name,
  prefix,
  subtitle,
  facts,
  children,
}: {
  name: string;
  prefix?: string | null;
  subtitle?: ReactNode;
  facts: readonly string[];
  children: ReactNode;
}) {
  return (
    <RowListItem className="gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">
          {name} {prefix && <Code className="text-muted-foreground font-normal">{prefix}…</Code>}
        </span>
        {subtitle && <span className="text-muted-foreground text-sm">{subtitle}</span>}
        <span className="text-muted-foreground text-sm">{facts.join(" · ")}</span>
      </div>
      {children}
    </RowListItem>
  );
}

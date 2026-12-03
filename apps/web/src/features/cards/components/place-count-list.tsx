import type { ReactNode } from "react";

import { SectionHeading } from "@/components/ui/section-heading";

export const PLACE_ROW_CLASS =
  "hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors";

export function PlaceListHeader({
  title,
  aside,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="px-3 pt-2.5 pb-1">
      <div className="flex items-baseline justify-between gap-2">
        <SectionHeading as="h3">{title}</SectionHeading>
        {aside}
      </div>
      {children}
    </div>
  );
}

export function PlaceCount({ name, count }: { name: string; count: number }) {
  return (
    <>
      <span className="truncate">{name}</span>
      <span className="text-muted-foreground ml-auto shrink-0 tabular-nums">&times;{count}</span>
    </>
  );
}

import type { ReactNode } from "react";
import { useState } from "react";

import { ShowMoreButton } from "@/components/show-more-button";
import { RowList } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";

const PREVIEW_ROWS = 50;

export function StoreCardList({
  id,
  title,
  count,
  actions,
  children,
}: {
  id: string;
  title: string;
  count: number;
  actions?: ReactNode;
  children: ReactNode[];
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  return (
    <section id={id} className="flex scroll-mt-28 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeading count={count}>{title}</SectionHeading>
        {actions}
      </div>
      <RowList variant="divided">{isExpanded ? children : children.slice(0, PREVIEW_ROWS)}</RowList>
      {children.length > PREVIEW_ROWS && (
        <ShowMoreButton
          count={children.length}
          expanded={isExpanded}
          onClick={() => setIsExpanded((value) => !value)}
        />
      )}
    </section>
  );
}

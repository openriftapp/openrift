import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { ShowMoreButton } from "@/components/show-more-button";
import { RowList, RowListItem, RowListLink } from "@/components/ui/row-list";
import { SectionHeading } from "@/components/ui/section-heading";
import { CardArtThumb } from "@/features/cards/components/card-art-thumb";
import { ImageHoverPreview } from "@/features/cards/components/printing-hover-preview";
import type { PricedCard } from "@/features/collections/hooks/use-collection-stats";
import { m } from "@/paraglide/messages.js";

const COLLAPSED_EXPENSIVE_PRINTINGS = 2;

function PreviewThumb({
  thumbnail,
  fullImage,
  landscape,
}: {
  thumbnail: string;
  fullImage?: string;
  landscape: boolean;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);

  return (
    <span
      ref={anchorRef}
      onPointerEnter={(event) => setHovered(event.pointerType === "mouse")}
      onPointerLeave={() => setHovered(false)}
    >
      <CardArtThumb src={thumbnail} landscape={landscape} className="h-20" />
      {hovered && (
        <ImageHoverPreview
          thumbnailUrl={thumbnail}
          fullUrl={fullImage ?? null}
          landscape={landscape}
          anchorRef={anchorRef}
        />
      )}
    </span>
  );
}

export function MostExpensivePrintings({
  printings,
  formatPrice,
}: {
  printings: PricedCard[];
  formatPrice: (value?: number | null) => string;
}) {
  const [expanded, setExpanded] = useState(false);

  if (printings.length === 0) {
    return null;
  }

  const visible = expanded ? printings : printings.slice(0, COLLAPSED_EXPENSIVE_PRINTINGS);

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading as="h3">{m.collections_stats_expensive_title()}</SectionHeading>
      <RowList>
        {visible.map((printing, index) => (
          <RowListItem key={printing.printingId}>
            <RowListLink
              render={
                <Link
                  to="/cards/$cardSlug/{-$printingSlug}"
                  params={{ cardSlug: printing.cardSlug }}
                />
              }
            >
              <span className="text-muted-foreground w-5 shrink-0 text-right tabular-nums">
                {index + 1}
              </span>
              {printing.thumbnail && (
                <PreviewThumb
                  thumbnail={printing.thumbnail}
                  fullImage={printing.fullImage}
                  landscape={printing.landscape}
                />
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{printing.name}</span>
              <span className="shrink-0 text-sm tabular-nums">{formatPrice(printing.price)}</span>
            </RowListLink>
          </RowListItem>
        ))}
      </RowList>
      {printings.length > COLLAPSED_EXPENSIVE_PRINTINGS && (
        <ShowMoreButton
          className="mt-0"
          count={printings.length}
          expanded={expanded}
          onClick={() => {
            setExpanded(!expanded);
          }}
        />
      )}
    </section>
  );
}

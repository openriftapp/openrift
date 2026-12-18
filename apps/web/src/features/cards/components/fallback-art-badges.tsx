import { enumLabel } from "@openrift/shared/enum-label";
import { fallbackArtDifferences } from "@openrift/shared/standard";
import type { Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";
import { GlobeIcon, ImagesIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useEnumOrders } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

const PILL_CLASS =
  "bg-background/85 text-foreground/90 flex items-center gap-[1.5cqi] rounded-[2cqi] px-[3cqi] py-[1.5cqi] text-[5.5cqi] font-medium shadow-md";

export function FallbackArtBadges({
  printing,
  artPrinting,
}: {
  printing: Printing;
  artPrinting: Printing | null;
}) {
  const { labels } = useEnumOrders();
  const badges = fallbackArtDifferences(printing, artPrinting).flatMap((tag): ReactNode[] => {
    switch (tag.kind) {
      case "substitute": {
        return [
          <span key="substitute" className={PILL_CLASS}>
            <ImagesIcon aria-hidden="true" className="size-[6cqi]" />
            {m.cards_fallback_substitute_art()}
          </span>,
        ];
      }
      case "language": {
        return [
          <span key="language" className={PILL_CLASS}>
            <GlobeIcon aria-hidden="true" className="size-[6cqi]" />
            {tag.language}
          </span>,
        ];
      }
      case "marker": {
        return [
          <span key={`marker-${tag.slug}`} className={PILL_CLASS}>
            {tag.label}
          </span>,
        ];
      }
      case "artVariant": {
        return [
          <span key="art-variant" className={PILL_CLASS}>
            {enumLabel(labels.artVariants, tag.slug)}
          </span>,
        ];
      }
      case "signed": {
        return [
          <span key="signed" className={PILL_CLASS}>
            {m.cards_flag_signed()}
          </span>,
        ];
      }
      case "finish": {
        return tag.slug === WellKnown.finish.SHATTER_FOIL
          ? []
          : [
              <span key="finish" className={PILL_CLASS}>
                {enumLabel(labels.finishes, tag.slug)}
              </span>,
            ];
      }
      default: {
        return [];
      }
    }
  });
  if (badges.length === 0) {
    return null;
  }
  return (
    <div className="@container pointer-events-none absolute inset-0 z-10">
      <div className="absolute inset-x-[2.5cqi] bottom-[2.5cqi] flex flex-wrap items-center justify-center gap-[1.5cqi]">
        {badges}
      </div>
    </div>
  );
}

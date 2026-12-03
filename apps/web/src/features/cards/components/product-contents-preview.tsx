import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import { sideKey } from "@openrift/shared/printing-side";
import type { Printing } from "@openrift/shared/types/catalog";
import { Link } from "@tanstack/react-router";

import { CardBrowserLayout } from "@/features/cards/components/card-browser-layout";
import { CatalogPrintingVariantLine } from "@/features/cards/components/printing-row";
import { StaticCardArt } from "@/features/cards/components/static-card-art";
import { SSR_RESPONSIVE_GRID_COLS } from "@/features/cards/hooks/use-responsive-columns";
import { CARD_BORDER_RADIUS, LABEL_HEIGHT } from "@/features/cards/lib/card-grid-constants";
import { needsCssRotation } from "@/lib/images";
import { cn } from "@/lib/utils";

const SIZES =
  "(min-width: 1920px) calc((100vw - 112px) / 8 - 12px), (min-width: 1600px) calc((100vw - 96px) / 7 - 12px), (min-width: 1280px) calc((100vw - 80px) / 6 - 12px), (min-width: 1024px) calc((100vw - 64px) / 5 - 12px), (min-width: 768px) calc((100vw - 48px) / 4 - 12px), (min-width: 640px) calc((100vw - 32px) / 3 - 12px), calc((100vw - 16px) / 2 - 12px)";

interface ProductContentsPreviewProps {
  printings: readonly Printing[];
  quantityByPrintingId: Record<string, number>;
}

/**
 * Plain markup: SSR has no viewport to virtualize against, so every cell must render.
 * Cell shape mirrors `CardThumbnail` to avoid a hydration shift.
 */
export function ProductContentsPreview({
  printings,
  quantityByPrintingId,
}: ProductContentsPreviewProps) {
  return (
    <CardBrowserLayout
      gridSlot={
        <ul className={cn("grid gap-4 pt-4", SSR_RESPONSIVE_GRID_COLS)}>
          {printings.map((printing) => (
            <li key={sideKey(printing)} className="rounded-lg p-1.5">
              <Link
                to="/cards/$cardSlug/{-$printingSlug}"
                params={{ cardSlug: printing.card.slug }}
                className="block"
              >
                <StaticCardArt
                  imageId={printing.images[0]?.imageId ?? null}
                  rotated={needsCssRotation(getOrientation(printing.card.types))}
                  name={legendDisplayName(printing.card)}
                  sizes={SIZES}
                />
                <div
                  className="mt-2.5 space-y-0.5 text-xs"
                  style={{ height: LABEL_HEIGHT, borderRadius: CARD_BORDER_RADIUS }}
                >
                  <div className="truncate font-medium">{legendDisplayName(printing.card)}</div>
                  <div className="text-muted-foreground flex min-w-0 items-center gap-1">
                    <CatalogPrintingVariantLine
                      printing={printing}
                      className="min-w-0 flex-nowrap overflow-hidden"
                    />
                    {quantityByPrintingId[printing.printingId] === undefined
                      ? null
                      : ` · ×${quantityByPrintingId[printing.printingId]}`}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      }
    />
  );
}

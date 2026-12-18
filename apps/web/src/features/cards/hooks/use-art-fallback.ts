import type { ArtFallback } from "@openrift/shared/standard";
import type { Printing } from "@openrift/shared/types/catalog";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";

import { catalogQueryOptions } from "@/features/cards/lib/catalog-queries";
import { CatalogSubsetContext } from "@/features/cards/lib/catalog-subset-context";
import { artFallback } from "@/features/cards/lib/tile-art";

export type GetArtFallback = (printing: Printing) => ArtFallback | null;

/**
 * Reads the slice a page provides through `CatalogSubsetContext`, else the catalog
 * if another surface already fetched it (`enabled: false`).
 */
export function useArtFallback(): GetArtFallback {
  "use memo";
  const subset = use(CatalogSubsetContext);
  const { data } = useQuery({ ...catalogQueryOptions, enabled: false });
  const printingsByCardId = (subset ?? data)?.printingsByCardId;
  return function getArtFallback(printing: Printing): ArtFallback | null {
    return artFallback(printing, printingsByCardId);
  };
}

import { useDeskCardPrintings } from "@/features/admin/hooks/use-printing-desk";
import type { ExistingDraftFace } from "@/features/catalog-workspace/lib/creation-draft";
import { existingFacesFromDeskRows } from "@/features/catalog-workspace/lib/creation-draft";

export function useCardFaces(cardSlug: string): ExistingDraftFace[] {
  const { data } = useDeskCardPrintings(cardSlug);
  return existingFacesFromDeskRows(data.printings).filter((face) => face.cardSlug === cardSlug);
}

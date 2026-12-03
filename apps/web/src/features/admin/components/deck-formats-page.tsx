import {
  AdminTaxonomyTable,
  EMPTY_TAXONOMY_DRAFT,
  toTaxonomyDraft,
} from "@/features/admin/components/admin-taxonomy-table";
import type { TaxonomyDraft } from "@/features/admin/components/admin-taxonomy-table";
import {
  useCreateDeckFormat,
  useDeckFormats,
  useDeleteDeckFormat,
  useReorderDeckFormats,
  useUpdateDeckFormat,
} from "@/features/decks/hooks/use-deck-formats";

interface DeckFormatRow {
  slug: string;
  label: string;
  sortOrder: number;
  isWellKnown: boolean;
}

export function DeckFormatsPage() {
  const { data } = useDeckFormats();
  const createMutation = useCreateDeckFormat({ inlineError: true });
  const updateMutation = useUpdateDeckFormat({ inlineError: true });
  const deleteMutation = useDeleteDeckFormat();
  const reorderMutation = useReorderDeckFormats();

  return (
    <AdminTaxonomyTable<DeckFormatRow, TaxonomyDraft>
      title="Deck Formats"
      description="Deck formats describe the construction rules a deck follows (e.g. Constructed, Freeform)."
      rows={data.deckFormats}
      emptyText="No deck formats yet."
      addLabel="Add Deck Format"
      slugPlaceholder="constructed"
      labelPlaceholder="Constructed"
      slugExamples="constructed, freeform"
      emptyDraft={EMPTY_TAXONOMY_DRAFT}
      toDraft={toTaxonomyDraft}
      onCreate={(draft) => createMutation.mutateAsync(draft)}
      onUpdate={(draft) =>
        updateMutation.mutateAsync({ slug: draft.slug, label: draft.label || undefined })
      }
      onDelete={(row) => deleteMutation.mutateAsync(row.slug)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
    />
  );
}

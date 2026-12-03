import {
  AdminTaxonomyTable,
  EMPTY_TAXONOMY_DRAFT,
  toTaxonomyDraft,
} from "@/features/admin/components/admin-taxonomy-table";
import type { TaxonomyDraft } from "@/features/admin/components/admin-taxonomy-table";
import {
  useArtVariants,
  useCreateArtVariant,
  useDeleteArtVariant,
  useReorderArtVariants,
  useUpdateArtVariant,
} from "@/features/admin/hooks/use-art-variants";

interface ArtVariantRow {
  slug: string;
  label: string;
  sortOrder: number;
  isWellKnown: boolean;
}

export function ArtVariantsPage() {
  const { data } = useArtVariants();
  const createMutation = useCreateArtVariant({ inlineError: true });
  const updateMutation = useUpdateArtVariant({ inlineError: true });
  const deleteMutation = useDeleteArtVariant();
  const reorderMutation = useReorderArtVariants();

  return (
    <AdminTaxonomyTable<ArtVariantRow, TaxonomyDraft>
      title="Art Variants"
      description="Art variants describe alternate artwork treatments for a printing (e.g. Normal, Alternate, Extended)."
      rows={data.artVariants}
      emptyText="No art variants yet."
      addLabel="Add Art Variant"
      slugPlaceholder="alternate"
      labelPlaceholder="Alternate Art"
      slugExamples="alternate, extended-art"
      emptyDraft={EMPTY_TAXONOMY_DRAFT}
      toDraft={toTaxonomyDraft}
      onCreate={(draft) => createMutation.mutateAsync(draft)}
      onUpdate={(draft) =>
        updateMutation.mutateAsync({ slug: draft.slug, label: draft.label || undefined })
      }
      onDelete={(row) => deleteMutation.mutateAsync(row.slug)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
      exportFilename="art-variants.json"
    />
  );
}

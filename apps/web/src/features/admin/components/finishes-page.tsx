import {
  AdminTaxonomyTable,
  EMPTY_TAXONOMY_DRAFT,
  toTaxonomyDraft,
} from "@/features/admin/components/admin-taxonomy-table";
import type { TaxonomyDraft } from "@/features/admin/components/admin-taxonomy-table";
import {
  useCreateFinish,
  useDeleteFinish,
  useFinishes,
  useReorderFinishes,
  useUpdateFinish,
} from "@/features/admin/hooks/use-finishes";

interface FinishRow {
  slug: string;
  label: string;
  sortOrder: number;
  isWellKnown: boolean;
}

export function FinishesPage() {
  const { data } = useFinishes();
  const createMutation = useCreateFinish({ inlineError: true });
  const updateMutation = useUpdateFinish({ inlineError: true });
  const deleteMutation = useDeleteFinish();
  const reorderMutation = useReorderFinishes();

  return (
    <AdminTaxonomyTable<FinishRow, TaxonomyDraft>
      title="Finishes"
      description="Finishes describe the physical treatment of a card (e.g. Non-Foil, Foil, Etched)."
      rows={data.finishes}
      emptyText="No finishes yet."
      addLabel="Add Finish"
      slugPlaceholder="foil"
      labelPlaceholder="Foil"
      slugExamples="foil, non-foil"
      emptyDraft={EMPTY_TAXONOMY_DRAFT}
      toDraft={toTaxonomyDraft}
      onCreate={(draft) => createMutation.mutateAsync(draft)}
      onUpdate={(draft) =>
        updateMutation.mutateAsync({ slug: draft.slug, label: draft.label || undefined })
      }
      onDelete={(row) => deleteMutation.mutateAsync(row.slug)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
      exportFilename="finishes.json"
    />
  );
}

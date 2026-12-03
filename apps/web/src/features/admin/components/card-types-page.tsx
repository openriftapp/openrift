import {
  AdminTaxonomyTable,
  EMPTY_TAXONOMY_DRAFT,
  toTaxonomyDraft,
} from "@/features/admin/components/admin-taxonomy-table";
import type { TaxonomyDraft } from "@/features/admin/components/admin-taxonomy-table";
import {
  useCardTypes,
  useCreateCardType,
  useDeleteCardType,
  useReorderCardTypes,
  useUpdateCardType,
} from "@/features/cards/hooks/use-card-types";

interface CardTypeRow {
  slug: string;
  label: string;
  sortOrder: number;
  isWellKnown: boolean;
}

export function CardTypesPage() {
  const { data } = useCardTypes();
  const createMutation = useCreateCardType({ inlineError: true });
  const updateMutation = useUpdateCardType({ inlineError: true });
  const deleteMutation = useDeleteCardType();
  const reorderMutation = useReorderCardTypes();

  return (
    <AdminTaxonomyTable<CardTypeRow, TaxonomyDraft>
      title="Card Types"
      description="Card types categorize cards by their game role (e.g. Unit, Spell, Battlefield, Legend, Rune)."
      rows={data.cardTypes}
      emptyText="No card types yet."
      addLabel="Add Card Type"
      slugPlaceholder="unit"
      labelPlaceholder="Unit"
      slugExamples="unit, battlefield"
      emptyDraft={EMPTY_TAXONOMY_DRAFT}
      toDraft={toTaxonomyDraft}
      onCreate={(draft) => createMutation.mutateAsync(draft)}
      onUpdate={(draft) =>
        updateMutation.mutateAsync({ slug: draft.slug, label: draft.label || undefined })
      }
      onDelete={(row) => deleteMutation.mutateAsync(row.slug)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
      exportFilename="card-types.json"
    />
  );
}

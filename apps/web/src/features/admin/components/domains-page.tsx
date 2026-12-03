import {
  ColorCell,
  ColorInput,
  ColorPreviewCell,
} from "@/features/admin/components/admin-crud-shared";
import { AdminTaxonomyTable } from "@/features/admin/components/admin-taxonomy-table";
import {
  useCreateDomain,
  useDeleteDomain,
  useDomains,
  useReorderDomains,
  useUpdateDomain,
} from "@/features/admin/hooks/use-domains";
import { validateHexColor } from "@/features/admin/lib/hex-color";

interface DomainRow {
  slug: string;
  label: string;
  sortOrder: number;
  isWellKnown: boolean;
  color: string | null;
}

interface DomainDraft {
  slug: string;
  label: string;
  color: string;
}

export function DomainsPage() {
  const { data } = useDomains();
  const createMutation = useCreateDomain({ inlineError: true });
  const updateMutation = useUpdateDomain({ inlineError: true });
  const deleteMutation = useDeleteDomain();
  const reorderMutation = useReorderDomains();

  return (
    <AdminTaxonomyTable<DomainRow, DomainDraft>
      title="Domains"
      rows={data.domains}
      emptyText="No domains yet."
      addLabel="Add Domain"
      slugPlaceholder="new-domain"
      labelPlaceholder="New Domain"
      slugExamples="new-domain"
      extraColumns={[
        {
          header: "Color",
          width: "w-36",
          cell: <ColorCell<DomainRow> />,
          editCell: <ColorInput<DomainDraft> placeholder="#CB212D" />,
          addCell: <ColorInput<DomainDraft> placeholder="#CB212D" />,
        },
        { header: "Preview", width: "w-28", cell: <ColorPreviewCell<DomainRow> /> },
      ]}
      emptyDraft={{ slug: "", label: "", color: "#737373" }}
      toDraft={(domain) => ({ slug: domain.slug, label: domain.label, color: domain.color ?? "" })}
      validate={(draft) => validateHexColor(draft.color, "#CB212D")}
      onCreate={(draft) =>
        createMutation.mutateAsync({
          slug: draft.slug,
          label: draft.label,
          color: draft.color.trim() || null,
        })
      }
      onUpdate={(draft) =>
        updateMutation.mutateAsync({
          slug: draft.slug,
          label: draft.label || undefined,
          color: draft.color.trim() || null,
        })
      }
      onDelete={(domain) => deleteMutation.mutateAsync(domain.slug)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
      exportFilename="domains.json"
    />
  );
}

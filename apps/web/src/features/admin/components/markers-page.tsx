import type { MarkerResponse } from "@openrift/shared/types/api/admin";

import { DescriptionCell, DescriptionInput } from "@/features/admin/components/admin-crud-shared";
import { AdminTaxonomyTable } from "@/features/admin/components/admin-taxonomy-table";
import {
  useCreateMarker,
  useDeleteMarker,
  useMarkers,
  useReorderMarkers,
  useUpdateMarker,
} from "@/features/admin/hooks/use-markers";

interface MarkerDraft {
  id: string;
  slug: string;
  label: string;
  description: string;
}

export function MarkersPage() {
  const { data } = useMarkers();
  const createMutation = useCreateMarker({ inlineError: true });
  const updateMutation = useUpdateMarker({ inlineError: true });
  const deleteMutation = useDeleteMarker();
  const reorderMutation = useReorderMarkers();

  return (
    <AdminTaxonomyTable<MarkerResponse, MarkerDraft>
      title="Markers"
      description="What is physically printed on a card. Printings with different markers are distinct and priced separately."
      rows={data.markers}
      getRowKey={(m) => m.id}
      emptyText="No markers yet."
      addLabel="Add Marker"
      slugPlaceholder="top-8"
      slugWidth="w-48"
      labelPlaceholder="Top 8"
      slugExamples="top-8"
      wellKnown={false}
      extraColumns={[
        {
          header: "Description",
          sortValue: (m) => m.description ?? "",
          cell: <DescriptionCell<MarkerResponse> />,
          editCell: <DescriptionInput<MarkerDraft> />,
          addCell: <DescriptionInput<MarkerDraft> />,
        },
      ]}
      emptyDraft={{ id: "", slug: "", label: "", description: "" }}
      toDraft={(m) => ({
        id: m.id,
        slug: m.slug,
        label: m.label,
        description: m.description ?? "",
      })}
      onCreate={(d) =>
        createMutation.mutateAsync({
          slug: d.slug,
          label: d.label,
          description: d.description.trim() || null,
        })
      }
      onUpdate={(d) =>
        updateMutation.mutateAsync({
          id: d.id,
          label: d.label || undefined,
          description: d.description.trim() || null,
        })
      }
      onDelete={(m) => deleteMutation.mutateAsync(m.id)}
      onReorder={(keys) => reorderMutation.mutateAsync(keys)}
      reorderPending={reorderMutation.isPending}
      exportFilename="markers.json"
      exportTransform={(rows) =>
        rows.map(({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest }) => rest)
      }
    />
  );
}

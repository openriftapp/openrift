import type { DismissedValueRow } from "@openrift/shared/contracts/admin/card-mutations";
import { useQuery } from "@tanstack/react-query";
import { Undo2Icon } from "lucide-react";

import { SettingsSection } from "@/components/layout/settings-section";
import { Button } from "@/components/ui/button";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { TextLink } from "@/components/ui/text-link";
import { TextCell } from "@/features/admin/components/admin-crud-shared";
import { AdminTable } from "@/features/admin/components/admin-table";
import type { AdminCellSlotProps, AdminColumnDef } from "@/features/admin/components/admin-table";
import {
  dismissedValuesQueryOptions,
  useRestoreCandidateValue,
} from "@/features/admin/hooks/use-admin-card-mutations";
import { adminKeys } from "@/features/admin/lib/admin-query-keys";
import {
  CARD_FIELD_LABELS,
  PRINTING_FIELD_LABELS,
} from "@/features/admin/lib/catalog-field-labels";

const FIELD_LABELS: Record<string, string> = {
  ...CARD_FIELD_LABELS,
  ...PRINTING_FIELD_LABELS,
  imageUrl: "Image",
};

function rowKey(row: DismissedValueRow): string {
  return `${row.kind}:${row.candidateId}:${row.field}`;
}

function ValueCell({ row }: AdminCellSlotProps<DismissedValueRow>) {
  if (!row) {
    return null;
  }
  if (row.field === "imageUrl" && typeof row.value === "string") {
    return (
      <TextLink render={<ExternalAnchor href={row.value} />} className="break-all">
        {row.value}
      </TextLink>
    );
  }
  return (
    <span className="break-words">
      {Array.isArray(row.value) ? row.value.join(", ") : String(row.value)}
    </span>
  );
}

function RestoreAction({ row }: AdminCellSlotProps<DismissedValueRow>) {
  const restore = useRestoreCandidateValue([adminKeys.dismissedValues, adminKeys.workspace]);
  if (!row) {
    return null;
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      pending={restore.isPending}
      onClick={() =>
        restore.mutate({ kind: row.kind, candidateId: row.candidateId, field: row.field })
      }
    >
      <Undo2Icon />
      Restore
    </Button>
  );
}

const fieldLabel = (row: DismissedValueRow) => FIELD_LABELS[row.field] ?? row.field;

const columns: AdminColumnDef<DismissedValueRow>[] = [
  {
    header: "Card",
    width: "w-56",
    sortValue: (row) => row.cardName,
    cell: <TextCell<DismissedValueRow> value={(row) => row.cardName} />,
  },
  {
    header: "Entry",
    width: "w-32",
    sortValue: (row) => row.shortCode ?? "",
    cell: <TextCell<DismissedValueRow> value={(row) => row.shortCode ?? "Card"} />,
  },
  {
    header: "Source",
    width: "w-40",
    sortValue: (row) => row.provider,
    cell: <TextCell<DismissedValueRow> value={(row) => row.provider} />,
  },
  {
    header: "Field",
    width: "w-40",
    sortValue: fieldLabel,
    cell: <TextCell<DismissedValueRow> value={fieldLabel} />,
  },
  { header: "Dismissed value", wrap: true, cell: <ValueCell /> },
];

export function DismissedValuesSection() {
  const { data } = useQuery(dismissedValuesQueryOptions);
  return (
    <SettingsSection
      title="Dismissed Suggestions"
      description="A dismissed value stays hidden until its source reports a different one."
    >
      <AdminTable
        columns={columns}
        data={data?.items ?? []}
        getRowKey={rowKey}
        emptyText="No dismissed suggestions."
        actions={<RestoreAction />}
      />
    </SettingsSection>
  );
}

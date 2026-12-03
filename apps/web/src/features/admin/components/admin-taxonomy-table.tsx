import type { ReactNode } from "react";

import { PageDescription } from "@/components/layout/page-top-bar";
import {
  DraftTextInput,
  LabelCell,
  SlugAddInput,
  SlugCell,
  validateSlugAndLabel,
  WellKnownCell,
} from "@/features/admin/components/admin-crud-shared";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { AdminTable } from "@/features/admin/components/admin-table";
import type { AdminColumnDef } from "@/features/admin/components/admin-table";
import { flatReorder } from "@/features/admin/lib/admin-reorder";

interface TaxonomyRow {
  slug: string;
  label: string;
}

export interface TaxonomyDraft {
  slug: string;
  label: string;
}

export const EMPTY_TAXONOMY_DRAFT: TaxonomyDraft = { slug: "", label: "" };

export function toTaxonomyDraft(row: TaxonomyRow): TaxonomyDraft {
  return { slug: row.slug, label: row.label };
}

function slugKey(row: TaxonomyRow): string {
  return row.slug;
}

function withoutWellKnown(rows: object[]): object[] {
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key !== "isWellKnown")),
  );
}

export function AdminTaxonomyTable<TRow extends TaxonomyRow, TDraft extends TaxonomyDraft>({
  title,
  description,
  rows,
  getRowKey,
  emptyText,
  addLabel,
  slugPlaceholder,
  slugWidth,
  labelPlaceholder,
  slugExamples,
  extraColumns = [],
  wellKnown = true,
  emptyDraft,
  toDraft,
  validate,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
  reorderPending,
  exportFilename,
  exportTransform = withoutWellKnown,
}: {
  title: string;
  description?: ReactNode;
  rows: TRow[];
  getRowKey?: (row: TRow) => string;
  emptyText: string;
  addLabel: string;
  slugPlaceholder: string;
  slugWidth?: string;
  labelPlaceholder: string;
  slugExamples: string;
  extraColumns?: AdminColumnDef<TRow, TDraft>[];
  wellKnown?: boolean;
  emptyDraft: TDraft;
  toDraft: (row: TRow) => TDraft;
  validate?: (draft: TDraft) => string | null;
  onCreate: (draft: TDraft) => Promise<unknown>;
  onUpdate: (draft: TDraft) => Promise<unknown>;
  onDelete: (row: TRow) => Promise<unknown>;
  onReorder: (keys: string[]) => Promise<unknown>;
  reorderPending: boolean;
  exportFilename?: string;
  exportTransform?: (rows: TRow[]) => unknown;
}) {
  const rowKey = getRowKey ?? slugKey;
  const columns: AdminColumnDef<TRow, TDraft>[] = [
    {
      header: "Slug",
      sortValue: (row) => row.slug,
      cell: <SlugCell<TRow> />,
      addCell: <SlugAddInput<TDraft> placeholder={slugPlaceholder} width={slugWidth} />,
    },
    {
      header: "Label",
      sortValue: (row) => row.label,
      cell: <LabelCell<TRow> />,
      editCell: <DraftTextInput<TaxonomyDraft> field="label" />,
      addCell: <DraftTextInput<TaxonomyDraft> field="label" placeholder={labelPlaceholder} />,
    },
    ...extraColumns,
  ];
  if (wellKnown) {
    columns.push({
      header: "Well-known",
      cell: <WellKnownCell<TRow & { isWellKnown: boolean }> />,
    });
  }

  return (
    <AdminTable
      columns={columns}
      data={rows}
      getRowKey={rowKey}
      emptyText={emptyText}
      topBar={(actions) => <AdminPageTopBar title={title} actions={actions} />}
      toolbar={description ? <PageDescription>{description}</PageDescription> : undefined}
      add={{
        emptyDraft,
        onSave: (draft) =>
          onCreate({ ...draft, slug: draft.slug.trim(), label: draft.label.trim() }),
        validate: (draft) =>
          validateSlugAndLabel(draft.slug, draft.label, slugExamples) ?? validate?.(draft) ?? null,
        label: addLabel,
      }}
      edit={{
        toDraft,
        onSave: (draft) => onUpdate({ ...draft, label: draft.label.trim() }),
        validate,
      }}
      reorder={{
        rowLabel: (row) => row.label,
        moves: flatReorder(rows, rowKey),
        onReorder,
        isPending: reorderPending,
      }}
      export={exportFilename ? { filename: exportFilename, transform: exportTransform } : undefined}
      delete={{ onDelete }}
    />
  );
}

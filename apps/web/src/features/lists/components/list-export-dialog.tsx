import type { ListEntryDetailResponse, ListKind } from "@openrift/shared/types/api/list";
import { useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { useCards } from "@/features/cards/hooks/use-cards";
import type { ExportPayload } from "@/features/collections/components/export-dialog";
import { ExportDialog } from "@/features/collections/components/export-dialog";
import { useCopies } from "@/features/collections/hooks/use-copies";
import { useFilteredListEntries } from "@/features/lists/hooks/use-filtered-list-entries";
import {
  hasReservedCopies,
  stacksFromListEntries,
  withoutReservedCopies,
} from "@/features/lists/lib/list-export";
import { m } from "@/paraglide/messages.js";

interface ListExportDialogProps {
  listName: string;
  kind: ListKind;
  entries: readonly ListEntryDetailResponse[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ListExportDialog({
  listName,
  kind,
  entries,
  open,
  onOpenChange,
}: ListExportDialogProps) {
  const { sidesByPrinting, printingsById, sets } = useCards();
  const [applyFilters, setApplyFilters] = useState(true);
  const [excludeReserved, setExcludeReserved] = useState(true);

  const { hasActiveFilters, filteredEntries } = useFilteredListEntries(kind, entries);
  const scopedEntries = hasActiveFilters && applyFilters ? filteredEntries : entries;

  const hasReserved = hasReservedCopies(scopedEntries);
  const exportEntries =
    hasReserved && excludeReserved ? withoutReservedCopies(scopedEntries) : scopedEntries;

  const { data: copies, isReady } = useCopies();
  const isLoading = kind === "copy" && !isReady;

  const payload: ExportPayload =
    kind === "card"
      ? {
          mode: "cards",
          lines: exportEntries.map((entry) => ({
            name: entry.cardName,
            quantity: entry.quantity,
          })),
        }
      : {
          mode: "printings",
          stacks: stacksFromListEntries(exportEntries, printingsById, sets, sidesByPrinting),
          ...(kind === "copy"
            ? { copiesById: new Map(copies.map((copy) => [copy.id, copy])) }
            : {}),
        };

  const scopeControls = (
    <>
      {hasActiveFilters && (
        <Field orientation="horizontal">
          <Checkbox
            id="list-export-apply-filters"
            checked={applyFilters}
            onCheckedChange={(checked) => setApplyFilters(checked === true)}
          />
          <FieldLabel htmlFor="list-export-apply-filters">
            {m.lists_export_apply_filters({
              shown: filteredEntries.length,
              total: entries.length,
            })}
          </FieldLabel>
        </Field>
      )}
      {hasReserved && (
        <Field orientation="horizontal">
          <Checkbox
            id="list-export-exclude-reserved"
            checked={excludeReserved}
            onCheckedChange={(checked) => setExcludeReserved(checked === true)}
          />
          <FieldLabel htmlFor="list-export-exclude-reserved">
            {m.lists_export_exclude_reserved()}
          </FieldLabel>
        </Field>
      )}
    </>
  );

  return (
    <ExportDialog
      title={m.lists_export_title()}
      filename={{ base: listName, fallback: "list" }}
      payload={payload}
      unit="card"
      successMessage={m.lists_export_success()}
      scopeControls={scopeControls}
      isLoading={kind === "copy" && isLoading}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

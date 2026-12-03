import { pluralize } from "@openrift/shared/strings";
import type { ProviderSettingResponse } from "@openrift/shared/types/api/admin";
import { Fragment, useEffect, useRef, useState } from "react";

import { ExpandToggle } from "@/components/ui/expand-toggle";
import { CandidateActiveCell } from "@/features/admin/components/candidate-active-cell";
import type { FieldDef } from "@/features/admin/components/candidate-field-defs";
import { CandidateSpreadsheetHeader } from "@/features/admin/components/candidate-spreadsheet-header";
import { CandidateValueCell } from "@/features/admin/components/candidate-value-cell";
import { foldedFieldKeys } from "@/features/admin/components/card-detail-shared";
import type { CandidateSpreadsheetRow } from "@/features/admin/lib/candidate-rows";
import { favoriteProviderSet, sortCandidateRows } from "@/features/admin/lib/candidate-rows";
import type { SourceSubmitter } from "@/features/admin/lib/candidate-submitter";
import { cn } from "@/lib/utils";

const CANDIDATE_COLUMN_WIDTH = 256;
const FIXED_COLUMNS_WIDTH = 160 + 256;

interface CandidateSpreadsheetProps<
  TKey extends string = string,
  TRow extends CandidateSpreadsheetRow = CandidateSpreadsheetRow,
> {
  fields: FieldDef<TKey>[];
  activeRow: Record<string, unknown> | null;
  candidateRows: TRow[];
  providerLabels?: Record<string, string>;
  providerNames?: Record<string, string>;
  submitters?: Record<string, SourceSubmitter>;
  providerSettings?: ProviderSettingResponse[];
  requiredKeys?: readonly string[];
  onCellClick?: (field: TKey, value: unknown, candidateId: string) => void;
  onActiveChange?: (field: TKey, value: unknown | null) => void;
  onCheck?: (candidateId: string) => void;
  onUncheck?: (candidateId: string) => void;
  columnActions?: React.ReactElement<{ row?: NoInfer<TRow> }>;
  columnClassName?: (row: NoInfer<TRow>) => string | undefined;
  cellWarning?: (fieldKey: string, candidateValue: unknown) => string | null;
  renderCandidateCell?: (field: FieldDef<TKey>, row: NoInfer<TRow>) => React.ReactNode | undefined;
  renderActiveCell?: (field: FieldDef<TKey>) => React.ReactNode | undefined;
  normalizeCandidate?: (fieldKey: string, value: unknown) => unknown;
  activeImageUrl?: string | null;
  costKeywords?: readonly string[];
  activeColumnBadge?: React.ReactNode;
  agreedFieldsFolded?: boolean;
  agreedFieldsOpenByDefault?: boolean;
  onAgreedFieldsFoldedChange?: (folded: boolean) => void;
  focusField?: string;
}

export function CandidateSpreadsheet<
  TKey extends string = string,
  TRow extends CandidateSpreadsheetRow = CandidateSpreadsheetRow,
>({
  fields,
  activeRow,
  candidateRows,
  providerLabels,
  providerNames,
  submitters,
  providerSettings,
  requiredKeys,
  onCellClick,
  onActiveChange,
  onCheck,
  onUncheck,
  columnActions,
  columnClassName,
  cellWarning,
  renderCandidateCell,
  renderActiveCell,
  normalizeCandidate,
  activeImageUrl,
  costKeywords = [],
  activeColumnBadge,
  agreedFieldsFolded,
  agreedFieldsOpenByDefault = false,
  onAgreedFieldsFoldedChange,
  focusField,
}: CandidateSpreadsheetProps<TKey, TRow>) {
  const favoriteProviders = favoriteProviderSet(providerSettings);
  const sortedRows = sortCandidateRows(candidateRows, providerLabels, providerSettings);

  const [acceptedKeys, setAcceptedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const foldedKeys = new Set(
    [...foldedFieldKeys(fields, sortedRows, activeRow, normalizeCandidate, requiredKeys)].filter(
      (key) => !acceptedKeys.has(key),
    ),
  );
  const firstFoldedKey = fields.find((field) => foldedKeys.has(field.key))?.key;

  const [editingField, setEditingField] = useState<string | null>(null);
  const [localCollapsed, setLocalCollapsed] = useState(
    () => !agreedFieldsOpenByDefault && (focusField === undefined || !foldedKeys.has(focusField)),
  );
  const collapsed = agreedFieldsFolded ?? localCollapsed;

  function toggleCollapsed() {
    if (onAgreedFieldsFoldedChange) {
      onAgreedFieldsFoldedChange(!collapsed);
      return;
    }
    setLocalCollapsed((c) => !c);
  }

  const tableRef = useRef<HTMLTableElement>(null);
  const scrolledToRef = useRef<string | null>(null);
  useEffect(() => {
    if (focusField === undefined || scrolledToRef.current === focusField) {
      return;
    }
    scrolledToRef.current = focusField;
    tableRef.current
      ?.querySelector(`[data-field-key="${focusField}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusField]);

  function foldToggleRow(key: string) {
    return (
      <tr key={`${key}+toggle`} className="bg-muted/30 hover:bg-muted/50 border-b">
        {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the toggle inside carries the label */}
        <td className="text-muted-foreground p-0 font-medium" colSpan={2 + sortedRows.length}>
          <ExpandToggle
            expanded={!collapsed}
            onClick={toggleCollapsed}
            className="w-full gap-1 px-3 py-1"
            chevronClassName="sticky left-3 size-3"
          >
            <span className="sticky left-7">
              {collapsed
                ? `${foldedKeys.size} ${pluralize(foldedKeys.size, "field")} everyone agrees on`
                : "Hide"}
            </span>
          </ExpandToggle>
        </td>
      </tr>
    );
  }

  return (
    <div className="relative w-fit max-w-full overflow-x-auto rounded-md border pb-3">
      <table
        ref={tableRef}
        className="table-fixed text-sm"
        style={{ width: FIXED_COLUMNS_WIDTH + CANDIDATE_COLUMN_WIDTH * sortedRows.length }}
      >
        <CandidateSpreadsheetHeader
          sortedRows={sortedRows}
          providerLabels={providerLabels}
          providerNames={providerNames}
          submitters={submitters}
          favoriteProviders={favoriteProviders}
          onCheck={onCheck}
          onUncheck={onUncheck}
          columnActions={columnActions}
          columnClassName={columnClassName}
          activeColumnBadge={activeColumnBadge}
        />
        <tbody>
          {fields.map((field) => {
            const isFolded = foldedKeys.has(field.key);
            const showToggle = field.key === firstFoldedKey;
            if (isFolded && collapsed) {
              return showToggle ? foldToggleRow(field.key) : null;
            }

            const activeValue = activeRow ? (activeRow[field.key] as unknown) : null;
            const isRequired = requiredKeys?.includes(field.key) ?? false;

            const fieldRow = (
              <tr
                key={field.key}
                data-field-key={field.key}
                className={cn(
                  "border-b last:border-b-0",
                  field.key === focusField && "outline-primary outline-2 -outline-offset-2",
                )}
              >
                <td className="bg-background sticky left-0 z-10 px-3 py-1.5 font-medium">
                  {field.label}
                  {isRequired && <span className="text-destructive ml-0.5">*</span>}
                </td>
                <CandidateActiveCell
                  field={field}
                  activeRow={activeRow}
                  activeValue={activeValue}
                  isRequired={isRequired}
                  editingField={editingField}
                  setEditingField={setEditingField}
                  onActiveChange={onActiveChange}
                  activeImageUrl={activeImageUrl}
                  costKeywords={costKeywords}
                  renderContent={renderActiveCell}
                />
                {sortedRows.map((row) => (
                  <CandidateValueCell
                    key={row.id}
                    field={field}
                    row={row}
                    activeRow={activeRow}
                    activeValue={activeValue}
                    providerLabels={providerLabels}
                    favoriteProviders={favoriteProviders}
                    normalizeCandidate={normalizeCandidate}
                    cellWarning={cellWarning}
                    renderContent={
                      renderCandidateCell as
                        | ((
                            field: FieldDef<TKey>,
                            row: CandidateSpreadsheetRow,
                          ) => React.ReactNode | undefined)
                        | undefined
                    }
                    onCellClick={
                      onCellClick &&
                      ((key: TKey, value: unknown, candidateId: string) => {
                        setAcceptedKeys((keys) => new Set(keys).add(key));
                        onCellClick(key, value, candidateId);
                      })
                    }
                  />
                ))}
              </tr>
            );

            if (!showToggle) {
              return fieldRow;
            }
            return (
              <Fragment key={`${field.key}+toggle`}>
                {foldToggleRow(field.key)}
                {fieldRow}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

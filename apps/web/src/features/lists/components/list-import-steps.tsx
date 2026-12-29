import type { Printing } from "@openrift/shared/types/catalog";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { DialogForm } from "@/components/ui/dialog-form";
import { ImportEntryRow } from "@/features/collections/components/import-entry-row";
import {
  ImportExactMatchesDisclosure,
  ImportParseErrorDetails,
  ImportPreviewStack,
  ImportRowsSection,
  ImportStatusBadges,
  ImportTextInput,
} from "@/features/collections/components/import-preview-chrome";
import type { ImportInputStepProps } from "@/features/collections/lib/import-input-step-props";
import type { MatchedEntry } from "@/features/collections/lib/import-matcher";
import { partitionMatchedEntries } from "@/features/collections/lib/import-summary";
import { m } from "@/paraglide/messages.js";

export function ListImportInputStep({
  rawText,
  onTextChange,
  onParse,
  onFileUpload,
  fileRef,
  parseErrors,
}: ImportInputStepProps) {
  return (
    <DialogForm onSubmit={() => onParse(rawText)}>
      <ImportTextInput
        value={rawText}
        onValueChange={onTextChange}
        placeholder={"1 Teemo, Scout\n3 Jinx, Rebel"}
        fileRef={fileRef}
        onFileUpload={onFileUpload}
        accept=".txt,.csv,text/plain,text/csv"
        uploadLabel={m.lists_import_upload_file()}
        actionLabel={m.lists_import_parse()}
        errors={parseErrors}
      />
    </DialogForm>
  );
}

export function ListImportPreviewStep({
  matchedEntries,
  allPrintings,
  rowCount,
  parseErrors,
  skippedIndices,
  expandedIndices,
  readyCount,
  toVerifyCount,
  needsAttentionCount,
  importableCount,
  skippedCount,
  totalCards,
  isImporting,
  onResolve,
  onSkip,
  onUnskip,
  onToggleExpand,
  onImport,
  onBack,
  submitLabel,
  children,
}: {
  matchedEntries: MatchedEntry[];
  allPrintings: Printing[];
  rowCount: number;
  parseErrors: string[];
  skippedIndices: Set<number>;
  expandedIndices: Set<number>;
  readyCount: number;
  toVerifyCount: number;
  needsAttentionCount: number;
  importableCount: number;
  skippedCount: number;
  totalCards: number;
  isImporting: boolean;
  onResolve: (index: number, printing: Printing) => void;
  onSkip: (index: number) => void;
  onUnskip: (index: number) => void;
  onToggleExpand: (index: number) => void;
  onImport: () => void;
  onBack: () => void;
  submitLabel?: string;
  /** What else the import needs to know, above the button. */
  children?: ReactNode;
}) {
  const { problematicEntries, exactEntries } = partitionMatchedEntries(matchedEntries);

  const renderRow = ({ entry, index }: { entry: MatchedEntry; index: number }) => (
    <ImportEntryRow
      key={`${entry.entry.cardName}-${index}`}
      entry={entry}
      allPrintings={allPrintings}
      index={index}
      isSkipped={skippedIndices.has(index)}
      isExpanded={expandedIndices.has(index)}
      onResolve={onResolve}
      onSkip={onSkip}
      onUnskip={onUnskip}
      onToggleExpand={onToggleExpand}
    />
  );

  return (
    <DialogForm onSubmit={onImport}>
      <ImportPreviewStack className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <p className="text-muted-foreground">
            {m.lists_import_lines({ count: rowCount })}
            {", "}
            {m.lists_import_cards({ count: matchedEntries.length })}
          </p>
          <Button variant="outline" size="sm" onClick={onBack}>
            {m.lists_import_back()}
          </Button>
        </div>

        {problematicEntries.length > 0 && (
          <ImportRowsSection
            title={m.lists_import_needs_review()}
            count={problematicEntries.length}
          >
            {problematicEntries.map((item) => renderRow(item))}
          </ImportRowsSection>
        )}

        <ImportParseErrorDetails errors={parseErrors} unit="line" />

        <ImportExactMatchesDisclosure count={exactEntries.length}>
          {exactEntries.map((item) => renderRow(item))}
        </ImportExactMatchesDisclosure>

        {children}

        <Callout variant="inset" className="flex flex-wrap items-center justify-between gap-3">
          <ImportStatusBadges
            readyCount={readyCount}
            toVerifyCount={toVerifyCount}
            needsAttentionCount={needsAttentionCount}
            skippedCount={skippedCount}
          />

          <Button type="submit" disabled={importableCount === 0} pending={isImporting}>
            {submitLabel ?? m.lists_import_add({ count: totalCards })}
          </Button>
        </Callout>
      </ImportPreviewStack>
    </DialogForm>
  );
}

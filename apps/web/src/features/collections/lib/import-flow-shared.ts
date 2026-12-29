import type { Printing } from "@openrift/shared/types/catalog";
import type { RefObject } from "react";
import { toast } from "sonner";

import type { MatchStatus, MatchedEntry } from "@/features/collections/lib/import-matcher";
import type { ImportEntry } from "@/features/collections/lib/import-parsers";
import { summarizeMatchedEntries } from "@/features/collections/lib/import-summary";
import type { ListImportIssue, ListImportLabels } from "@/features/lists/lib/list-import-parser";
import { parseListImport } from "@/features/lists/lib/list-import-parser";
import { m } from "@/paraglide/messages.js";

export const STATUS_SORT_ORDER: Record<MatchStatus, number> = {
  unresolved: 0,
  "needs-review": 1,
  exact: 2,
};

export const IMPORT_BATCH_SIZE = 500;

export type ImportStep = "input" | "preview";

export interface ImportParseSetters {
  setRowCount: (rowCount: number) => void;
  setParseErrors: (errors: string[]) => void;
  setMatchedEntries: (entries: MatchedEntry[]) => void;
  setSkippedIndices: (indices: Set<number>) => void;
  setExpandedIndices: (indices: Set<number>) => void;
  setStep: (step: ImportStep) => void;
}

export function listImportIssueText(issue: ListImportIssue): string {
  switch (issue.code) {
    case "unreadable": {
      return m.lists_import_issue_unreadable({ line: issue.line, text: issue.text });
    }
    case "zeroQuantity": {
      return m.lists_import_issue_zero_quantity({ line: issue.line });
    }
    case "missingName": {
      return m.lists_import_issue_missing_name({ line: issue.line });
    }
  }
}

export function runImportParse(
  text: string,
  labels: ListImportLabels,
  buildSorted: (entries: ImportEntry[]) => MatchedEntry[],
  setters: ImportParseSetters,
): void {
  const { entries, errors, issues, rowCount } = parseListImport(text, labels);
  setters.setRowCount(rowCount);
  setters.setParseErrors([...errors, ...issues.map((issue) => listImportIssueText(issue))]);

  if (entries.length === 0) {
    return;
  }

  const sorted = buildSorted(entries);
  setters.setMatchedEntries(sorted);
  setters.setSkippedIndices(new Set());

  const nonExact = new Set<number>();
  for (const [index, entry] of sorted.entries()) {
    if (entry.status !== "exact") {
      nonExact.add(index);
    }
  }
  setters.setExpandedIndices(nonExact);

  setters.setStep("preview");
}

/** Older spreadsheets save in the Windows encoding, which is not valid UTF-8 past plain letters. */
export function decodeFile(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export async function handleImportFileUpload(
  event: React.ChangeEvent<HTMLInputElement>,
  fileRef: RefObject<HTMLInputElement | null>,
  setRawText: (text: string) => void,
  handleParse: (text: string) => void | Promise<void>,
): Promise<void> {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }
  let text: string;
  try {
    text = decodeFile(await file.arrayBuffer());
  } catch {
    toast.error(m.collections_import_toast_file_read_failed());
    return;
  }
  setRawText(text);
  await handleParse(text);
  if (fileRef.current) {
    fileRef.current.value = "";
  }
}

export interface ImportEntryHandlers {
  handleResolve: (index: number, printing: Printing) => void;
  handleSkip: (index: number) => void;
  handleUnskip: (index: number) => void;
  handleToggleExpand: (index: number) => void;
}

export function createImportEntryHandlers(
  setMatchedEntries: (updater: (prev: MatchedEntry[]) => MatchedEntry[]) => void,
  setSkippedIndices: (updater: (prev: Set<number>) => Set<number>) => void,
  setExpandedIndices: (updater: (prev: Set<number>) => Set<number>) => void,
): ImportEntryHandlers {
  const handleResolve: ImportEntryHandlers["handleResolve"] = (index, printing) => {
    setMatchedEntries((prev) =>
      prev.map((entry, entryIndex) =>
        entryIndex === index
          ? { ...entry, resolvedPrinting: printing, status: "exact" as MatchStatus }
          : entry,
      ),
    );
  };

  const handleSkip = (index: number) => {
    setSkippedIndices((prev) => new Set([...prev, index]));
  };

  const handleUnskip = (index: number) => {
    setSkippedIndices((prev) => {
      const next = new Set(prev);
      next.delete(index);
      return next;
    });
  };

  const handleToggleExpand = (index: number) => {
    setExpandedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return { handleResolve, handleSkip, handleUnskip, handleToggleExpand };
}

export interface ImportSelection {
  importableEntries: MatchedEntry[];
  summary: ReturnType<typeof summarizeMatchedEntries>;
  skippedCount: number;
}

export function deriveImportSummary(
  matchedEntries: MatchedEntry[],
  skippedIndices: Set<number>,
): ImportSelection {
  const importableEntries = matchedEntries.filter(
    (entry, index) => entry.resolvedPrinting && !skippedIndices.has(index),
  );
  const summary = summarizeMatchedEntries(matchedEntries, skippedIndices);
  const skippedCount = skippedIndices.size;
  return { importableEntries, summary, skippedCount };
}

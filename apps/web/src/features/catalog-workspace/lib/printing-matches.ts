import type {
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";

import { PRINTING_FIELD_LABELS } from "@/features/admin/lib/catalog-field-labels";
import type { PrintingValueLabels } from "@/features/admin/lib/field-value-text";
import { EMPTY_VALUE_TEXT, formatCatalogFieldValue } from "@/features/admin/lib/field-value-text";

type Candidate = Pick<
  CandidatePrintingResponse,
  | "shortCode"
  | "language"
  | "finish"
  | "artVariant"
  | "rarity"
  | "size"
  | "isSigned"
  | "markerSlugs"
>;

type Existing = Pick<
  AdminPrintingResponse,
  | "id"
  | "shortCode"
  | "language"
  | "finish"
  | "artVariant"
  | "rarity"
  | "size"
  | "isSigned"
  | "markerSlugs"
  | "canonicalRank"
>;

const MATCH_FIELDS = ["finish", "artVariant", "markerSlugs", "rarity", "size", "isSigned"] as const;

type MatchField = (typeof MATCH_FIELDS)[number];

interface PrintingMatch<P> {
  printing: P;
  differs: MatchField[];
}

export interface PrintingMatches<P> {
  matches: PrintingMatch<P>[];
  sameCodeOtherLanguages: number;
}

function sameMarkers(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((slug) => b.includes(slug));
}

function differingFields(candidate: Candidate, printing: Existing): MatchField[] {
  return MATCH_FIELDS.filter((field) => {
    if (field === "markerSlugs") {
      return !sameMarkers(candidate.markerSlugs, printing.markerSlugs);
    }
    const proposed = candidate[field];
    return proposed !== null && proposed !== printing[field];
  });
}

/** Same code and language, closest first. A null source value never counts as a difference. */
export function closestPrintings<P extends Existing>(
  candidate: Candidate,
  printings: readonly P[],
): PrintingMatches<P> {
  const sameCode = printings.filter((printing) => printing.shortCode === candidate.shortCode);
  const matches = sameCode
    .filter((printing) => candidate.language === null || printing.language === candidate.language)
    .map((printing) => ({ printing, differs: differingFields(candidate, printing) }))
    .toSorted(
      (a, b) =>
        a.differs.length - b.differs.length || a.printing.canonicalRank - b.printing.canonicalRank,
    );
  return { matches, sameCodeOtherLanguages: sameCode.length - matches.length };
}

const COMPARED_FIELDS = [
  "finish",
  "artVariant",
  "markerSlugs",
  "rarity",
  "size",
  "isSigned",
  "distributionChannelSlugs",
] as const;

interface ComparedRow {
  field: (typeof COMPARED_FIELDS)[number];
  source: string;
  existing: string;
  differs: boolean;
}

/** A field the source leaves empty never counts as a difference; no markers is a statement. */
export function compareRows(
  lead: CandidatePrintingResponse,
  printing: AdminPrintingResponse,
  labels: PrintingValueLabels,
): ComparedRow[] {
  return COMPARED_FIELDS.map((field) => {
    const source = formatCatalogFieldValue(field, sortedValue(lead[field]), labels);
    const existing = formatCatalogFieldValue(field, sortedValue(printing[field]), labels);
    const stated = field === "markerSlugs" || source !== EMPTY_VALUE_TEXT;
    return { field, source, existing, differs: stated && source !== existing };
  });
}

function sortedValue<T>(value: T): T {
  return (Array.isArray(value) ? value.toSorted() : value) as T;
}

export function differsSummary(rows: readonly ComparedRow[]): string {
  const differing = rows.filter((row) => row.differs);
  return differing.length === 0
    ? "matches everything the source states"
    : `differs in ${differing.map((row) => PRINTING_FIELD_LABELS[row.field].toLowerCase()).join(", ")}`;
}

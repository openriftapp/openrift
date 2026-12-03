import type { AdminPrintingResponse } from "@openrift/shared/types/api/admin";
import { useState } from "react";

import { LanguageChip } from "@/components/language-chip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { SegmentedControlOption } from "@/components/ui/segmented-control";
import { AdminFilterSelect } from "@/features/admin/components/admin-filters";

export type PrintingMarkerFilter = "all" | "with" | "without";

const ALL = "all";

const MARKER_OPTIONS: SegmentedControlOption<PrintingMarkerFilter>[] = [
  { value: "all", label: "All" },
  { value: "with", label: "With markers" },
  { value: "without", label: "No markers" },
];

const FIELDS_SHOWN_OPTIONS: SegmentedControlOption<"differences" | "all-fields">[] = [
  { value: "differences", label: "Differences" },
  { value: "all-fields", label: "All fields" },
];

export interface PrintingFilterBarProps {
  availableLanguages: string[];
  availableSets: [string, string][];
  showMarkerFilter: boolean;
  languageFilter: string | null;
  setFilter: string | null;
  markerFilter: PrintingMarkerFilter;
  onLanguageFilterChange: (language: string | null) => void;
  onSetFilterChange: (setSlug: string | null) => void;
  onMarkerFilterChange: (filter: PrintingMarkerFilter) => void;
}

export function filterPrintings(
  printings: readonly AdminPrintingResponse[],
  filters: { language: string | null; setSlug: string | null; marker: PrintingMarkerFilter },
): AdminPrintingResponse[] {
  return printings.filter((p) => {
    if (filters.setSlug && p.setSlug !== filters.setSlug) {
      return false;
    }
    if (filters.language && p.language !== filters.language) {
      return false;
    }
    if (filters.marker === "with" && p.markerSlugs.length === 0) {
      return false;
    }
    if (filters.marker === "without" && p.markerSlugs.length > 0) {
      return false;
    }
    return true;
  });
}

export function usePrintingFilters(printings: readonly AdminPrintingResponse[]): {
  filteredPrintings: AdminPrintingResponse[];
  filters: PrintingFilterBarProps;
} {
  const [setFilter, setSetFilter] = useState<string | null>(null);
  const [languageFilter, setLanguageFilter] = useState<string | null>(null);
  const [markerFilter, setMarkerFilter] = useState<PrintingMarkerFilter>("all");

  const availableSets = [
    ...new Map(printings.map((p) => [p.setSlug, p.setName ?? p.setSlug])).entries(),
  ];
  const availableLanguages = [...new Set(printings.map((p) => p.language))].toSorted();
  const hasMarkered = printings.some((p) => p.markerSlugs.length > 0);
  const hasMarkerless = printings.some((p) => p.markerSlugs.length === 0);

  return {
    filteredPrintings: filterPrintings(printings, {
      language: languageFilter,
      setSlug: setFilter,
      marker: markerFilter,
    }),
    filters: {
      availableLanguages,
      availableSets,
      showMarkerFilter: hasMarkered && hasMarkerless,
      languageFilter,
      setFilter,
      markerFilter,
      onLanguageFilterChange: setLanguageFilter,
      onSetFilterChange: setSetFilter,
      onMarkerFilterChange: setMarkerFilter,
    },
  };
}

export function PrintingFilterBar({
  availableLanguages,
  availableSets,
  showMarkerFilter,
  languageFilter,
  setFilter,
  markerFilter,
  onLanguageFilterChange,
  onSetFilterChange,
  onMarkerFilterChange,
  agreedFieldsFolded,
  onAgreedFieldsFoldedChange,
}: PrintingFilterBarProps & {
  agreedFieldsFolded: boolean;
  onAgreedFieldsFoldedChange: (folded: boolean) => void;
}) {
  const setItems = [
    { value: ALL, label: "Every set" },
    ...availableSets.map(([slug, name]) => ({ value: slug, label: name })),
  ];

  return (
    <>
      <SegmentedControl
        aria-label="Source fields shown"
        value={agreedFieldsFolded ? "differences" : "all-fields"}
        onValueChange={(next) => onAgreedFieldsFoldedChange(next === "differences")}
        options={FIELDS_SHOWN_OPTIONS}
      />

      {availableLanguages.length > 1 && (
        <SegmentedControl
          aria-label="Language"
          value={languageFilter ?? ALL}
          onValueChange={(next) => onLanguageFilterChange(next === ALL ? null : next)}
          options={[
            { value: ALL, label: "All" },
            ...availableLanguages.map((language) => ({
              value: language,
              label: <LanguageChip code={language} />,
            })),
          ]}
        />
      )}

      {availableSets.length > 1 && (
        <AdminFilterSelect
          options={setItems}
          value={setFilter ?? ALL}
          onChange={(value) => onSetFilterChange(value === ALL ? null : value)}
          label="Set"
          className="w-44"
        />
      )}

      {showMarkerFilter && (
        <SegmentedControl
          aria-label="Markers"
          value={markerFilter}
          onValueChange={onMarkerFilterChange}
          options={MARKER_OPTIONS}
        />
      )}
    </>
  );
}

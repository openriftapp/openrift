import { matchesCardQuery } from "@openrift/shared/card-search";
import { formatPrintingCode } from "@openrift/shared/printing-code";
import type { Printing } from "@openrift/shared/types/catalog";
import { WellKnown } from "@openrift/shared/well-known";
import { useState } from "react";

import { ComboboxPicker } from "@/components/combobox-picker";
import { LanguageChip } from "@/components/language-chip";
import { useCards } from "@/features/cards/hooks/use-cards";

const MAX_MATCHES = 8;

/** Finds an existing face by its code. Each face is offered once, however many printings show it. */
export function SideSearch({
  id,
  excludeFaceIds = [],
  disabled = false,
  onPick,
}: {
  id?: string;
  excludeFaceIds?: readonly string[];
  disabled?: boolean;
  onPick: (side: Printing) => void;
}) {
  const { allPrintings } = useCards();
  const [query, setQuery] = useState("");

  const needle = query.trim();
  const matches: Printing[] = [];
  if (needle.length >= 3) {
    const seen = new Set(excludeFaceIds);
    for (const side of allPrintings) {
      if (matches.length >= MAX_MATCHES) {
        break;
      }
      if (!seen.has(side.faceId) && matchesCardQuery(needle, [side.shortCode, side.publicCode])) {
        seen.add(side.faceId);
        matches.push(side);
      }
    }
  }

  return (
    <ComboboxPicker
      trigger="input"
      filter="none"
      id={id}
      aria-label="Code of the other face"
      placeholder="SGN-T05"
      disabled={disabled}
      query={query}
      onQueryChange={setQuery}
      value={null}
      clearOnSelect
      options={matches.map((side) => ({
        value: side.faceId,
        label: `${side.card.name} · ${formatPrintingCode(side.publicCode)} · ${side.finish}`,
        detail:
          side.language === WellKnown.language.EN ? undefined : (
            <LanguageChip code={side.language} />
          ),
      }))}
      emptyText={needle.length >= 3 ? "No face has that code." : "Type at least three characters."}
      onChange={(faceId) => {
        const side = matches.find((match) => match.faceId === faceId);
        if (side) {
          onPick(side);
          setQuery("");
        }
      }}
    />
  );
}

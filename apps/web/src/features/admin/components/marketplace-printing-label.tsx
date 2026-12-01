import { printingLabelParts } from "@openrift/shared/printing-label";
import type { UnifiedMappingPrintingResponse } from "@openrift/shared/types/api/admin";
import { Fragment } from "react";

import { LanguageChip } from "@/components/language-chip";
import { cn } from "@/lib/utils";

import { usePrintingPairNames } from "./printing-pair-names";

const MATCH_CLASS = "underline decoration-2 underline-offset-2";

export function PrintingLabel({
  printing,
  highlightFinish,
  highlightLanguage,
  highlightMarkers,
  languageChip = false,
}: {
  printing: Pick<
    UnifiedMappingPrintingResponse,
    "shortCode" | "markerSlugs" | "finish" | "language" | "size"
  > & { printingId?: string };
  highlightFinish?: string;
  highlightLanguage?: string;
  highlightMarkers?: boolean;
  languageChip?: boolean;
}) {
  const pairName = usePrintingPairNames().get(printing.printingId ?? "");
  const langMatches = highlightLanguage !== undefined && printing.language === highlightLanguage;
  const finishMatches = highlightFinish !== undefined && printing.finish === highlightFinish;
  const parts = printingLabelParts(
    printing.shortCode,
    printing.markerSlugs,
    printing.finish,
    printing.language,
    printing.size,
  );
  const partClasses = [
    ...(printing.language ? [langMatches ? MATCH_CLASS : undefined] : []),
    undefined,
    highlightMarkers ? MATCH_CLASS : undefined,
    finishMatches ? MATCH_CLASS : undefined,
    "text-warning",
  ];
  const chipLanguage = languageChip && printing.language ? printing.language : null;
  const shownParts = chipLanguage === null ? parts : parts.slice(1);
  const shownClasses = chipLanguage === null ? partClasses : partClasses.slice(1);
  return (
    <span className={cn(chipLanguage !== null && "inline-flex items-center gap-1")}>
      {pairName !== undefined && (
        <span className={cn("font-sans", chipLanguage === null && "mr-1")}>{pairName}</span>
      )}
      {chipLanguage !== null && (
        <span
          className={cn(
            "inline-flex border-b-2 pb-0.5",
            langMatches ? "border-current" : "border-transparent",
          )}
        >
          <LanguageChip code={chipLanguage} />
        </span>
      )}
      <span>
        {shownParts.map((part, index) => (
          <Fragment key={index}>
            {index > 0 && ":"}
            <span className={shownClasses[index]}>{part}</span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}

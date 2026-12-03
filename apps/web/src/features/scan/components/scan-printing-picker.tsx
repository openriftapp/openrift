import { legendDisplayName } from "@openrift/shared/card-name";
import { sideKey } from "@openrift/shared/printing-side";
import type { Printing } from "@openrift/shared/types/catalog";
import { useState } from "react";

import { PickerList, PickerRow } from "@/components/ui/picker-list";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import { PrintingLanguageTabs } from "@/features/cards/components/printing-language-tabs";
import { PrintingRowContent } from "@/features/cards/components/printing-row";
import { printingDisplayName } from "@/features/cards/lib/card-meta";
import type { PickerRequest } from "@/features/scan/lib/scan-resolve";
import { useScanPrefsStore } from "@/features/scan/stores/scan-prefs-store";
import { m } from "@/paraglide/messages.js";

interface ScanPrintingPickerProps {
  request: PickerRequest | null;
  onPick: (printing: Printing) => void;
  onDismiss: () => void;
  title?: string;
  description?: string;
}

function PrintingPickList({
  items,
  candidates,
  currentId,
  onPick,
}: {
  items: Printing[];
  candidates: Printing[];
  currentId?: string;
  onPick: (printing: Printing) => void;
}) {
  const current = items.find((candidate) => candidate.printingId === currentId);
  const [highlightedId, setHighlightedId] = useState(current ? sideKey(current) : "");

  return (
    <PickerList highlightedId={highlightedId} onHighlightChange={setHighlightedId}>
      {items.map((candidate) => {
        const isCurrent = candidate.printingId === currentId;
        return (
          <PickerRow
            key={sideKey(candidate)}
            value={sideKey(candidate)}
            selected={isCurrent}
            aria-current={isCurrent || undefined}
            onSelect={() => onPick(candidate)}
          >
            <PrintingRowContent
              printing={candidate}
              // Full candidate set, not the tab's: the variant label needs every sibling.
              siblings={candidates}
              name={printingDisplayName(candidate)}
              right={
                isCurrent ? (
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {m.scan_picker_current()}
                  </span>
                ) : null
              }
            />
          </PickerRow>
        );
      })}
    </PickerList>
  );
}

export function ScanPrintingPicker({
  request,
  onPick,
  onDismiss,
  title,
  description,
}: ScanPrintingPickerProps) {
  const resolvedTitle = title ?? m.scan_picker_title();
  const cardLanguage = useScanPrefsStore((state) => state.cardLanguage);
  const open = request !== null;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onDismiss();
    }
  };

  const candidates = request?.candidates ?? [];
  const languages = candidates.map((candidate) => candidate.language);
  // EN is the fallback default: most stacks are in it.
  const statedLanguage =
    cardLanguage !== null && languages.includes(cardLanguage) ? cardLanguage : null;
  const defaultLanguage = statedLanguage ?? (languages.includes("EN") ? "EN" : languages[0]);

  const renderList = (items: Printing[]) => (
    <PrintingPickList
      items={items}
      candidates={candidates}
      currentId={request?.currentId}
      onPick={onPick}
    />
  );

  const body =
    request === null ? null : (
      // Keyed on the request so a new one re-derives its default tab.
      // Candidates arrive sorted language-first; no order is passed separately.
      <PrintingLanguageTabs
        key={`${request.artKey}:${candidates[0]?.printingId}`}
        printings={candidates}
        defaultLanguage={defaultLanguage}
        className="min-h-0"
        contentClassName="flex min-h-0 flex-col"
      >
        {renderList}
      </PrintingLanguageTabs>
    );

  const cardNames = [...new Set(candidates.map((candidate) => legendDisplayName(candidate.card)))];
  const resolvedDescription =
    description ?? (request ? m.scan_picker_description({ name: cardNames.join(" / ") }) : "");

  return (
    <ResponsiveDialog open={open} onOpenChange={handleOpenChange}>
      <ResponsiveDialogContent dialogClassName="max-w-md" drawerClassName="gap-3">
        <ResponsiveDialogTitle>{resolvedTitle}</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>{resolvedDescription}</ResponsiveDialogDescription>
        <div className="flex min-h-0 flex-col md:max-h-96">{body}</div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

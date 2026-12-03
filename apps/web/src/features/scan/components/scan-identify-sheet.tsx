import type { Printing } from "@openrift/shared/types/catalog";
import { useState } from "react";

import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { PickerList, PickerRow } from "@/components/ui/picker-list";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import { Spinner } from "@/components/ui/spinner";
import { CardMiniRow } from "@/features/cards/components/card-mini-row";
import { ScanIdentifySearch } from "@/features/scan/components/scan-identify-search";
import type { IdentifyCandidate } from "@/features/scan/lib/scan-identify";
import { m } from "@/paraglide/messages.js";

interface ScanIdentifySheetProps {
  open: boolean;
  snapshot: string | null;
  pending: boolean;
  failed: boolean;
  candidates: IdentifyCandidate[];
  allPrintings: Printing[];
  onPick: (candidate: IdentifyCandidate) => void;
  onPickPrinting: (printing: Printing) => void;
  onDismiss: () => void;
}

function CandidatePickList({
  candidates,
  onPick,
}: {
  candidates: IdentifyCandidate[];
  onPick: (candidate: IdentifyCandidate) => void;
}) {
  const [highlightedId, setHighlightedId] = useState("");

  return (
    <PickerList highlightedId={highlightedId} onHighlightChange={setHighlightedId}>
      {candidates.map((candidate) => (
        <PickerRow key={candidate.key} value={candidate.key} onSelect={() => onPick(candidate)}>
          {/* The bank knows the artwork, not the printing: no rarity, no
              domains, so the lead is the art strip alone. */}
          <CardMiniRow
            imageId={candidate.key}
            landscape={candidate.landscape}
            artClassName="h-10"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{candidate.name ?? candidate.detail}</span>
            {candidate.name !== null && (
              <span className="text-muted-foreground block truncate font-mono text-xs">
                {candidate.detail}
              </span>
            )}
          </span>
        </PickerRow>
      ))}
    </PickerList>
  );
}

/** Manual pick when the scanner will not lock: the captured frame and its best matches as thumbnails. */
export function ScanIdentifySheet({
  open,
  snapshot,
  pending,
  failed,
  candidates,
  allPrintings,
  onPick,
  onPickPrinting,
  onDismiss,
}: ScanIdentifySheetProps) {
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      onDismiss();
    }
  };

  const list = <CandidatePickList candidates={candidates} onPick={onPick} />;

  const body = (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex gap-3">
        {/* The guide is an upright card outline whatever the card's orientation,
          so the snapshot always has the same shape. */}
        {snapshot !== null && (
          <img
            src={snapshot}
            alt=""
            className="bg-muted rounded-card h-32 w-24 shrink-0 object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          {pending && (
            <p className="text-muted-foreground flex items-center gap-2">
              <Spinner aria-hidden="true" />
              {m.scan_identify_recognising()}
            </p>
          )}
          {!pending && failed && (
            <p className="text-muted-foreground">{m.scan_identify_failed()}</p>
          )}
          {!pending && !failed && candidates.length === 0 && (
            <Empty>
              <EmptyHeader>
                <EmptyDescription>{m.scan_identify_empty()}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {!pending && candidates.length > 0 && list}
        </div>
      </div>
      {!pending && <ScanIdentifySearch allPrintings={allPrintings} onPick={onPickPrinting} />}
    </div>
  );

  const title = m.scan_identify_title();
  const description = pending ? m.scan_identify_pending_description() : null;

  return (
    <ResponsiveDialog open={open} onOpenChange={handleOpenChange}>
      <ResponsiveDialogContent dialogClassName="max-w-md" drawerClassName="gap-3">
        <ResponsiveDialogTitle>{title}</ResponsiveDialogTitle>
        {description && <ResponsiveDialogDescription>{description}</ResponsiveDialogDescription>}
        <div className="min-h-0 overflow-y-auto md:max-h-96">{body}</div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

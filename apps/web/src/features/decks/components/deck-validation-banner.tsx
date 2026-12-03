import type { DeckViolation } from "@openrift/shared/deck-rules";
import { CircleAlertIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { IssuesPopover } from "@/features/decks/components/deck-zone-header";

/** Purely presentational: the public share page renders it, so owner-only deck hooks must never run here. */
export function ViolationBadge({
  formatLabel,
  violations,
  progress,
}: {
  formatLabel: string;
  violations: DeckViolation[];
  progress?: string;
}) {
  return (
    <IssuesPopover issues={violations} nativeButton={false} trigger={<span />}>
      <Badge variant="warning" className="shrink-0 cursor-pointer rounded-md">
        {formatLabel}
        {progress && <span className="tabular-nums">· {progress}</span>}
        <CircleAlertIcon className="size-3" />
      </Badge>
    </IssuesPopover>
  );
}

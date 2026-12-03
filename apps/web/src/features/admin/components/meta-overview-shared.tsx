import { formatDayTime } from "@openrift/shared/format-date";
import type { MetaResultsState } from "@openrift/shared/meta-results";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { AdminCellSlotProps } from "@/features/admin/components/admin-table";
import type { TriggerEntry } from "@/features/admin/lib/meta-admin-triggers";
import { RESULTS_DISPLAY } from "@/features/admin/lib/meta-mirror-view";
import type { MetaRunCell, MetaTone } from "@/features/admin/lib/meta-source-overview";
import { sourceProviderDisplay } from "@/features/admin/lib/meta-source-review";
import { cn } from "@/lib/utils";

const DOT_CLASS: Record<MetaTone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  running: "bg-primary",
  off: "bg-muted-foreground/50",
};

const TONE_LABEL: Record<MetaTone, string> = {
  ok: "Healthy",
  warn: "Warning",
  bad: "Failing",
  running: "Running",
  off: "Not scheduled",
};

export function MetaToneDot({ tone }: { tone: MetaTone }) {
  return (
    <span
      role="img"
      aria-label={TONE_LABEL[tone]}
      className={cn("inline-block size-2 shrink-0 rounded-full", DOT_CLASS[tone])}
    />
  );
}

export function MetaRunCellView({ cell, title }: { cell: MetaRunCell; title?: string }) {
  return (
    <div className="min-w-0">
      <div
        className={cn(
          "flex items-center gap-2",
          cell.tone === "warn" && "text-warning",
          cell.tone === "bad" && "text-destructive",
        )}
      >
        <MetaToneDot tone={cell.tone} />
        <span>{title ?? (cell.at === null ? "never" : formatDayTime(cell.at))}</span>
      </div>
      <div className="text-muted-foreground text-xs">
        {[title === undefined || cell.at === null ? "" : formatDayTime(cell.at), cell.detail]
          .filter((part) => part !== "")
          .join(" · ")}
      </div>
    </div>
  );
}

export function MetaProviderBadge({ provider }: { provider: string }) {
  const display = sourceProviderDisplay(provider);
  return <Badge variant={display.variant}>{display.label}</Badge>;
}

export function MetaResultsBadge({
  results,
  detail,
}: {
  results: MetaResultsState;
  detail?: ReactNode;
}) {
  const display = RESULTS_DISPLAY[results];
  const badge = <Badge variant={display.variant}>{display.label}</Badge>;
  if (!detail) {
    return badge;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {badge}
      <span className="text-muted-foreground text-xs">{detail}</span>
    </div>
  );
}

export function JobLabelCell<TRow extends { entry: TriggerEntry }>({
  row,
}: AdminCellSlotProps<TRow>) {
  if (!row) {
    return null;
  }
  return (
    <>
      <div className="font-medium">{row.entry.label}</div>
      <div className="text-muted-foreground">{row.entry.description}</div>
    </>
  );
}

export function JobLastRunCell<TRow extends { cell: MetaRunCell | null }>({
  row,
}: AdminCellSlotProps<TRow>) {
  if (!row || row.cell === null) {
    return null;
  }
  return <MetaRunCellView cell={row.cell} />;
}

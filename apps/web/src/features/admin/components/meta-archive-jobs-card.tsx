import { useState } from "react";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ExpandToggle } from "@/components/ui/expand-toggle";
import type { AdminCellSlotProps } from "@/features/admin/components/admin-table";
import { AdminTable } from "@/features/admin/components/admin-table";
import { JobLabelCell, JobLastRunCell } from "@/features/admin/components/meta-overview-shared";
import { useMetaArchiveJobs, useStartMetaJob } from "@/features/admin/hooks/use-admin-meta-catalog";
import type { TriggerEntry } from "@/features/admin/lib/meta-admin-triggers";
import {
  ARCHIVE_KIND_BY_TRIGGER,
  ARCHIVE_TRIGGERS,
} from "@/features/admin/lib/meta-admin-triggers";
import { runningRunId } from "@/features/admin/lib/meta-catalog-display";
import type { MetaRunCell } from "@/features/admin/lib/meta-source-overview";
import { latestRun } from "@/features/admin/lib/meta-source-overview";
import { summarizeRunResult } from "@/lib/job-run-display";

interface ArchiveJobRow {
  entry: TriggerEntry;
  cell: MetaRunCell | null;
}

function RunAction({
  row,
  disabled,
  pendingTrigger,
  onRun,
}: AdminCellSlotProps<ArchiveJobRow> & {
  disabled: boolean;
  pendingTrigger?: string;
  onRun: (entry: TriggerEntry) => void;
}) {
  if (!row) {
    return null;
  }
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled}
      pending={pendingTrigger === row.entry.trigger}
      onClick={() => {
        onRun(row.entry);
      }}
    >
      Run
    </Button>
  );
}

/** Archive jobs re-derive published events from mirrors already held; neither belongs to a source. */
export function ArchiveJobsCard() {
  const { data } = useMetaArchiveJobs();
  const runs = data?.runs ?? [];
  const run = useStartMetaJob();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<TriggerEntry | null>(null);

  const anyRunning = ARCHIVE_TRIGGERS.some(
    (entry) => runningRunId(runs, ARCHIVE_KIND_BY_TRIGGER[entry.trigger] ?? "") !== null,
  );

  function lastRunCell(entry: TriggerEntry): MetaRunCell | null {
    const last = latestRun(runs, ARCHIVE_KIND_BY_TRIGGER[entry.trigger] ?? "");
    if (last === undefined) {
      return null;
    }
    return {
      tone: last.status === "failed" ? "bad" : last.status === "running" ? "running" : "ok",
      at: last.startedAt,
      detail:
        last.errorMessage ??
        summarizeRunResult(last.result, { running: last.status === "running" }),
    };
  }

  async function start(entry: TriggerEntry) {
    setConfirming(null);
    await run.start(entry.trigger, entry.label);
  }

  return (
    <Card>
      <CardHeader>
        <ExpandToggle
          expanded={open}
          onClick={() => setOpen(!open)}
          className="text-base font-medium"
        >
          Archive maintenance
        </ExpandToggle>
      </CardHeader>
      {open && (
        <CardContent>
          <AdminTable
            bare
            columns={[
              {
                header: "Job",
                width: "max-w-md",
                wrap: true,
                cell: <JobLabelCell<ArchiveJobRow> />,
              },
              { header: "Last run", cell: <JobLastRunCell<ArchiveJobRow> /> },
            ]}
            data={ARCHIVE_TRIGGERS.map((entry) => ({ entry, cell: lastRunCell(entry) }))}
            getRowKey={(row) => row.entry.trigger}
            actions={
              <RunAction
                disabled={anyRunning || run.isPending}
                pendingTrigger={run.pendingTrigger}
                onRun={(entry) => {
                  if (entry.confirm === undefined) {
                    void start(entry);
                  } else {
                    setConfirming(entry);
                  }
                }}
              />
            }
          />
        </CardContent>
      )}
      {confirming?.confirm !== undefined && (
        <ConfirmActionDialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setConfirming(null);
            }
          }}
          title={confirming.confirm.title}
          description={confirming.confirm.body(null)}
          confirmLabel={confirming.confirm.action}
          destructive={false}
          isPending={run.isPending}
          onConfirm={() => void start(confirming)}
        />
      )}
    </Card>
  );
}

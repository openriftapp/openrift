import type { JobScheduleView } from "@openrift/shared/contracts/admin/job-schedules";
import type {
  MetaSource,
  MetaSyncSettings,
  MetaSyncStatus,
} from "@openrift/shared/contracts/admin/meta-catalog";
import { formatDayTime } from "@openrift/shared/format-date";
import { metaSourceJobPrefix } from "@openrift/shared/job-run-kinds";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Heading } from "@/components/heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedBar } from "@/components/ui/segmented-bar";
import { TextLink } from "@/components/ui/text-link";
import { InstantCell } from "@/features/admin/components/admin-crud-shared";
import type { AdminCellSlotProps } from "@/features/admin/components/admin-table";
import { AdminTable } from "@/features/admin/components/admin-table";
import { JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { HealthCard } from "@/features/admin/components/meta-health-card";
import type { SourcedAlert } from "@/features/admin/components/meta-health-card";
import {
  JobLabelCell,
  JobLastRunCell,
  MetaToneDot,
} from "@/features/admin/components/meta-overview-shared";
import { MetaJobRunControl, MetaRunMenu } from "@/features/admin/components/meta-run-menu";
import { useRejectPassingNoResults } from "@/features/admin/hooks/use-admin-meta-catalog";
import { useJobSchedulesQuery } from "@/features/admin/hooks/use-job-schedules";
import type { MetaSearch } from "@/features/admin/lib/admin-meta-search";
import {
  BACKFILL_TRIGGERS_BY_SOURCE,
  catalogueSource,
  TRIGGER_GROUPS,
} from "@/features/admin/lib/meta-admin-triggers";
import type { TriggerEntry } from "@/features/admin/lib/meta-admin-triggers";
import { META_SOURCE_LABELS } from "@/features/admin/lib/meta-catalog-display";
import { autoPublishRuleSentence } from "@/features/admin/lib/meta-mirror-view";
import type { MetaRunCell } from "@/features/admin/lib/meta-source-overview";
import {
  collectDetail,
  collectKind,
  latestRun,
  refreshCell,
  refreshKind,
  sourceTone,
  triggerKind,
} from "@/features/admin/lib/meta-source-overview";
import { formatCount } from "@/lib/format";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn } from "@/lib/utils";

interface Segment {
  key: string;
  count: number;
  label: string;
  description: string;
  colorClass: string;
  target?: { label: string; search: MetaSearch };
  action?: ReactNode;
}

function RejectPassingButton({ source, count }: { source: MetaSource; count: number }) {
  const reject = useRejectPassingNoResults(source);
  const [open, setOpen] = useState(false);

  async function rejectAll() {
    let result: Awaited<ReturnType<typeof reject.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      result = await reject.mutateAsync();
    });
    if (ok && result) {
      toast.success(`Rejected ${formatCount(result.rejected)} events`);
      setOpen(false);
    }
  }

  return (
    <>
      <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setOpen(true)}>
        Reject all
      </Button>
      <ConfirmActionDialog
        open={open}
        onOpenChange={setOpen}
        title={`Reject ${formatCount(count)} events?`}
        description="They passed the auto-publish rule but have no results on the source. Refresh mirror never offers a rejected event again. Each one can be restored from the Mirror table."
        confirmLabel="Reject all"
        isPending={reject.isPending}
        onConfirm={() => void rejectAll()}
      />
    </>
  );
}

function SegmentBar({ segments, label }: { segments: Segment[]; label: string }) {
  if (segments.every((segment) => segment.count === 0)) {
    return <div role="img" aria-label={label} className="bg-muted h-3.5 w-full rounded-sm" />;
  }
  return (
    <SegmentedBar
      role="img"
      aria-label={label}
      className="bg-muted h-3.5 gap-0.5 rounded-sm"
      segments={segments.map((segment) => ({
        key: segment.key,
        value: segment.count,
        className: cn("min-w-1.5", segment.colorClass),
      }))}
    />
  );
}

function SegmentLegend({ segments }: { segments: Segment[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {segments.map((segment) => (
        <div key={segment.key} className="flex gap-2.5">
          <span className={cn("mt-1.5 size-3 shrink-0 rounded-sm", segment.colorClass)} />
          <div>
            <dt>
              <span className="font-semibold tabular-nums">{formatCount(segment.count)}</span>{" "}
              {segment.label}
              {segment.target !== undefined && segment.count > 0 && (
                <>
                  {" · "}
                  <TextLink
                    className="text-sm"
                    render={
                      <Link
                        from="/admin/meta"
                        to="/admin/meta"
                        search={(prev) => ({
                          ...prev,
                          detail: undefined,
                          ...segment.target?.search,
                        })}
                      />
                    }
                  >
                    {segment.target.label}
                  </TextLink>
                </>
              )}
              {segment.action !== undefined && segment.count > 0 && (
                <>
                  {" · "}
                  {segment.action}
                </>
              )}
            </dt>
            <dd className="text-muted-foreground text-sm">{segment.description}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

function mirrorTarget(
  source: MetaSource,
  view: Pick<MetaSearch, "triage" | "bucket">,
  label = "Open",
): Segment["target"] {
  return {
    label,
    search: { tab: "catalogue", source: catalogueSource(source), triage: undefined, ...view },
  };
}

function mirrorSegments(source: MetaSource, status: MetaSyncStatus): Segment[] {
  const { catalog, counts } = status;
  return [
    {
      key: "published",
      count: counts.accepted,
      label: "published",
      description: "On the public archive.",
      colorClass: "bg-primary",
      target: mirrorTarget(source, { triage: "accepted" }),
    },
    {
      key: "decision",
      count: catalog.needsDecision,
      label: "need a decision",
      description: "Pass the auto-publish rule and have results, but were not published.",
      colorClass: "bg-warning",
      target: mirrorTarget(source, { bucket: "needsDecision" }, "Decide"),
    },
    {
      key: "no-results",
      count: catalog.passingNoResults,
      label: "pass the rule, no results",
      description: "The source recorded no rounds. Publishing one would add an empty event.",
      colorClass: "bg-muted-foreground/60",
      target: mirrorTarget(source, { bucket: "passingNoResults" }),
      action: <RejectPassingButton source={source} count={catalog.passingNoResults} />,
    },
    {
      key: "skipped-upcoming",
      count: catalog.skippedUpcoming,
      label: "skipped, not started",
      description: "Judged again on every mirror refresh until they start.",
      colorClass: "bg-chart-2",
      target: mirrorTarget(source, { bucket: "skippedUpcoming" }),
    },
    {
      key: "skipped-past",
      count: catalog.skippedPast,
      label: "skipped, past",
      description: "Do not pass the auto-publish rule. Nothing more happens to them.",
      colorClass: "bg-border",
      target: mirrorTarget(source, { bucket: "skippedPast" }),
    },
    {
      key: "held",
      count: catalog.held,
      label: "held by a live event",
      description: "A live event from another source covers the same store and day.",
      colorClass: "bg-chart-3",
      target: mirrorTarget(source, { bucket: "held" }),
    },
    {
      key: "rejected",
      count: counts.dismissed,
      label: "rejected",
      description: "Turned down by hand. Refresh mirror never offers them again.",
      colorClass: "bg-destructive/60",
      target: mirrorTarget(source, { triage: "dismissed" }),
    },
  ];
}

function resultSegments(source: MetaSource, status: MetaSyncStatus): Segment[] {
  const { catalog } = status;
  return [
    {
      key: "final",
      count: catalog.final,
      label: "final",
      description: "Standings collected, no more checks.",
      colorClass: "bg-success",
      target: mirrorTarget(source, { bucket: "final" }),
    },
    {
      key: "collecting",
      count: catalog.collecting,
      label: "collecting results",
      description: "Started. Checked again while standings can still change.",
      colorClass: "bg-chart-1",
      target: mirrorTarget(source, { bucket: "collecting" }),
    },
    {
      key: "not-started",
      count: catalog.notStarted,
      label: "not started",
      description:
        catalog.firstStartAt === null
          ? "First check when each one starts."
          : `First check when each one starts. The next starts ${formatDayTime(catalog.firstStartAt)}.`,
      colorClass: "bg-chart-2",
      target: mirrorTarget(source, { bucket: "notStarted" }),
    },
    {
      key: "no-results",
      count: catalog.noResults,
      label: "no results",
      description: "Started, but the source recorded nothing. No more checks.",
      colorClass: "bg-border",
      target: mirrorTarget(source, { bucket: "noResults" }),
    },
  ];
}

function jobCell(
  source: MetaSource,
  kind: string,
  status: MetaSyncStatus,
  scheduled: boolean,
  now: Date,
): MetaRunCell | null {
  const run = latestRun(status.runs, kind);
  if (kind === refreshKind(source)) {
    return refreshCell(run, scheduled, now);
  }
  if (run === undefined) {
    return null;
  }
  if (kind === collectKind(source)) {
    return collectDetail(run);
  }
  return {
    tone: run.status === "failed" ? "bad" : run.status === "running" ? "running" : "ok",
    at: run.startedAt,
    detail: run.errorMessage ?? "",
  };
}

interface SourceJobRow {
  entry: TriggerEntry;
  cron: string | null;
  nextRun: string | null;
  cell: MetaRunCell | null;
}

function JobScheduleCell({ row }: AdminCellSlotProps<SourceJobRow>) {
  if (!row) {
    return null;
  }
  return (
    <span className={cn(row.cron === null && "text-muted-foreground")}>{row.cron ?? "Manual"}</span>
  );
}

function JobRunAction({
  row,
  source,
  status,
}: AdminCellSlotProps<SourceJobRow> & { source?: MetaSource; status?: MetaSyncStatus }) {
  if (!row || !source || !status) {
    return null;
  }
  return (
    <MetaJobRunControl
      source={source}
      runs={status.runs}
      entry={row.entry}
      pendingTriage={status.counts.new}
    />
  );
}

export function MetaSourceDetail({
  source,
  status,
  alerts,
  settings,
  now,
}: {
  source: MetaSource;
  status: MetaSyncStatus | undefined;
  alerts: SourcedAlert[];
  settings: MetaSyncSettings | undefined;
  now: Date;
}) {
  const schedules = useJobSchedulesQuery();
  const scheduleByKind = new Map<string, JobScheduleView>(
    (schedules.data?.jobs ?? []).map((job) => [job.kind, job]),
  );
  const label = META_SOURCE_LABELS[source];

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <TextLink
          variant="muted"
          className="text-sm"
          render={
            <Link
              from="/admin/meta"
              to="/admin/meta"
              search={(prev) => ({ ...prev, detail: undefined })}
            />
          }
        >
          Overview
        </TextLink>
        <Heading level={2} className="flex items-center gap-2">
          {status !== undefined && (
            <MetaToneDot
              tone={sourceTone(
                alerts.map((alert) => alert.id),
                status.runs,
                source,
              )}
            />
          )}
          {label}
        </Heading>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          from="/admin/meta"
          to="/admin/meta"
          search={(prev) => ({
            ...prev,
            detail: undefined,
            tab: "catalogue" as const,
            source: catalogueSource(source),
          })}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Mirror table
        </Link>
        <Link
          to="/admin/job-runs"
          search={{ runPrefix: metaSourceJobPrefix(source) }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          All runs
        </Link>
        {status !== undefined && (
          <MetaRunMenu source={source} runs={status.runs} pendingTriage={status.counts.new} />
        )}
      </div>
    </div>
  );

  if (status === undefined) {
    return (
      <div className="space-y-4">
        {header}
        <JobRunStatusMessage status="running">Loading…</JobRunStatusMessage>
      </div>
    );
  }

  const mirror = mirrorSegments(source, status);
  const results = resultSegments(source, status);
  const refreshEntry = TRIGGER_GROUPS[source].find(
    (entry) => entry.scheduleKey === refreshKind(source),
  );
  const jobs = [...TRIGGER_GROUPS[source], ...BACKFILL_TRIGGERS_BY_SOURCE[source].idle];

  return (
    <div className="space-y-4">
      {header}
      {alerts.length > 0 && <HealthCard alerts={alerts} />}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>
              Mirrored{" "}
              <span className="text-muted-foreground tabular-nums">
                {formatCount(status.catalog.total)} events
              </span>
            </CardTitle>
            {refreshEntry !== undefined && (
              <p className="text-muted-foreground text-sm">{refreshEntry.description}</p>
            )}
          </div>
          {settings !== undefined && (
            <span className="text-muted-foreground text-sm">
              {autoPublishRuleSentence(source, settings)}
            </span>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <SegmentBar
            segments={mirror}
            label={mirror.map((segment) => `${segment.count} ${segment.label}`).join(", ")}
          />
          <SegmentLegend segments={mirror} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Results of published events{" "}
            <span className="text-muted-foreground tabular-nums">
              {formatCount(results.reduce((sum, segment) => sum + segment.count, 0))}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <SegmentBar
            segments={results}
            label={results.map((segment) => `${segment.count} ${segment.label}`).join(", ")}
          />
          <SegmentLegend segments={results} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Jobs</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <AdminTable
            bare
            columns={[
              {
                header: "Job",
                width: "max-w-md",
                wrap: true,
                cell: <JobLabelCell<SourceJobRow> />,
              },
              { header: "Schedule (UTC)", cell: <JobScheduleCell /> },
              { header: "Last run", cell: <JobLastRunCell<SourceJobRow> /> },
              {
                header: "Next run",
                cell: <InstantCell<SourceJobRow> at={(row) => row.nextRun} />,
              },
            ]}
            data={jobs.map((entry) => {
              const kind = triggerKind(source, entry);
              const schedule = scheduleByKind.get(kind);
              const cron = schedule?.schedule ?? null;
              return {
                entry,
                cron,
                nextRun: schedule?.nextRun ?? null,
                cell: jobCell(source, kind, status, cron !== null, now),
              };
            })}
            getRowKey={(row) => row.entry.trigger}
            actions={<JobRunAction source={source} status={status} />}
          />
        </CardContent>
      </Card>
    </div>
  );
}

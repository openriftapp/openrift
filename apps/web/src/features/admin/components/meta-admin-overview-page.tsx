import type { MetaSource, MetaSyncStatus } from "@openrift/shared/contracts/admin/meta-catalog";
import { formatDayTime, formatRelativeTime } from "@openrift/shared/format-date";
import type { MetaOverlayQueueRow } from "@openrift/shared/types/api/meta";
import { getRouteApi, Link } from "@tanstack/react-router";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CardLink } from "@/components/ui/card-link";
import { TextLink } from "@/components/ui/text-link";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import type { AdminCellSlotProps } from "@/features/admin/components/admin-table";
import { AdminTable } from "@/features/admin/components/admin-table";
import { JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { ArchiveJobsCard } from "@/features/admin/components/meta-archive-jobs-card";
import { HealthCard } from "@/features/admin/components/meta-health-card";
import type { SourcedAlert } from "@/features/admin/components/meta-health-card";
import { MetaRunCellView, MetaToneDot } from "@/features/admin/components/meta-overview-shared";
import { MetaRunMenu } from "@/features/admin/components/meta-run-menu";
import { MetaSourceDetail } from "@/features/admin/components/meta-source-detail";
import { RefreshCountdownButton } from "@/features/admin/components/refresh-countdown-button";
import {
  SYNC_STATUS_POLL_MS,
  useMetaSyncSettings,
  useMetaSyncStatus,
} from "@/features/admin/hooks/use-admin-meta-catalog";
import { useAdminMetaOverlays } from "@/features/admin/hooks/use-admin-meta-overlays";
import { useMetaEventCorrections } from "@/features/admin/hooks/use-admin-meta-submissions";
import type { MetaSearch } from "@/features/admin/lib/admin-meta-search";
import { catalogueSource } from "@/features/admin/lib/meta-admin-triggers";
import {
  META_SOURCE_LABELS,
  metaSyncAlerts,
  overlayCountsForProvider,
} from "@/features/admin/lib/meta-catalog-display";
import type { MetaRun, MetaRunCell } from "@/features/admin/lib/meta-source-overview";
import {
  autoPublishRuleText,
  collectDetail,
  collectKind,
  latestRun,
  metaJobLabel,
  newestRun,
  overdueOf,
  refreshCell,
  refreshKind,
  sourceTone,
} from "@/features/admin/lib/meta-source-overview";
import { useMountedAt } from "@/hooks/use-mounted-at";
import { formatCount } from "@/lib/format";
import { summarizeRunResult } from "@/lib/job-run-display";
import { cn } from "@/lib/utils";

const routeApi = getRouteApi("/_app/_authenticated/admin/meta");

const SOURCES: MetaSource[] = ["uvsgames", "playloltcg", "topdeck", "playriftbound"];

function sourceAlerts(
  source: MetaSource,
  status: MetaSyncStatus | undefined,
  overlays: readonly MetaOverlayQueueRow[],
  now: Date,
): SourcedAlert[] {
  if (status === undefined) {
    return [];
  }
  const { unresolvedCards } = overlayCountsForProvider(overlays, source);
  return metaSyncAlerts(status, unresolvedCards, now).map((alert) => ({ ...alert, source }));
}

function lastRunCell(source: MetaSource, run: MetaRun, now: Date): MetaRunCell {
  if (run.kind === refreshKind(source)) {
    return refreshCell(run, false, now);
  }
  if (run.kind === collectKind(source)) {
    return collectDetail(run);
  }
  return {
    tone: run.status === "failed" ? "bad" : run.status === "running" ? "running" : "ok",
    at: run.startedAt,
    detail:
      run.errorMessage ?? summarizeRunResult(run.result, { running: run.status === "running" }),
  };
}

function NotApplicable() {
  return <span className="text-muted-foreground">n/a</span>;
}

interface SourceOverviewRow {
  source: MetaSource;
  status: MetaSyncStatus | undefined;
  alertIds: string[];
  now: Date;
}

type SourceCellProps = AdminCellSlotProps<SourceOverviewRow>;

function SourceNameCell({ row }: SourceCellProps) {
  if (!row) {
    return null;
  }
  return (
    <span className="flex items-center gap-2">
      {row.status !== undefined && (
        <MetaToneDot tone={sourceTone(row.alertIds, row.status.runs, row.source)} />
      )}
      <TextLink
        variant="inherit"
        className="font-medium"
        render={
          <Link
            from="/admin/meta"
            to="/admin/meta"
            search={(prev) => ({ ...prev, detail: row.source })}
          />
        }
      >
        {META_SOURCE_LABELS[row.source]}
      </TextLink>
    </span>
  );
}

function RefreshCell({ row }: SourceCellProps) {
  if (!row) {
    return null;
  }
  if (row.status === undefined) {
    return <JobRunStatusMessage status="running">Loading…</JobRunStatusMessage>;
  }
  const { runs, schedules } = row.status;
  return (
    <MetaRunCellView
      cell={refreshCell(
        latestRun(runs, refreshKind(row.source)),
        schedules[refreshKind(row.source)] === true,
        row.now,
      )}
    />
  );
}

function PublishedCell({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  const { archive } = row.status;
  return (
    <>
      <div className="tabular-nums">{formatCount(archive.events)}</div>
      <div className="text-muted-foreground text-xs">
        +{formatCount(archive.addedLast7Days)} in 7 days
      </div>
    </>
  );
}

function NotStartedCell({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  const { catalog } = row.status;
  return (
    <>
      <div className="tabular-nums">{formatCount(catalog.notStarted)}</div>
      {catalog.firstStartAt !== null && (
        <div className="text-muted-foreground text-xs">
          first {formatDayTime(catalog.firstStartAt)}
        </div>
      )}
    </>
  );
}

function CollectingCell({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  if (collectKind(row.source) === null) {
    return <NotApplicable />;
  }
  return <span className="tabular-nums">{formatCount(row.status.catalog.collecting)}</span>;
}

function OverdueCell({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  if (collectKind(row.source) === null) {
    return <NotApplicable />;
  }
  const { catalog } = row.status;
  const overdue = overdueOf(catalog, row.now);
  return (
    <>
      <div
        className={cn(
          "tabular-nums",
          overdue.behind ? "text-warning font-semibold" : "text-muted-foreground",
        )}
      >
        {formatCount(overdue.count)}
      </div>
      <div className="text-muted-foreground text-xs">
        {overdue.behind && overdue.oldestAt !== null
          ? `oldest ${formatRelativeTime(overdue.oldestAt, { now: row.now })}`
          : catalog.nextCheckAt === null
            ? ""
            : `next ${formatDayTime(catalog.nextCheckAt)}`}
      </div>
    </>
  );
}

function LastRunCell({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  const newest = newestRun(row.status.runs);
  if (newest === undefined) {
    return <span className="text-muted-foreground">No runs yet</span>;
  }
  return (
    <MetaRunCellView
      cell={lastRunCell(row.source, newest, row.now)}
      title={metaJobLabel(newest.kind)}
    />
  );
}

function SourceRunMenu({ row }: SourceCellProps) {
  if (!row || row.status === undefined) {
    return null;
  }
  return (
    <MetaRunMenu source={row.source} runs={row.status.runs} pendingTriage={row.status.counts.new} />
  );
}

function DecisionCard({
  title,
  count,
  caption,
  target,
}: {
  title: string;
  count: string;
  caption: string;
  target: MetaSearch;
}) {
  return (
    <CardLink
      size="sm"
      className="gap-0 px-4"
      render={
        <Link from="/admin/meta" to="/admin/meta" search={(prev) => ({ ...prev, ...target })} />
      }
    >
      <div className="text-muted-foreground text-sm">{title}</div>
      <div
        className={cn(
          "text-lg font-semibold tabular-nums",
          count === "0" && "text-muted-foreground",
        )}
      >
        {count}
      </div>
      <div className="text-muted-foreground text-xs">{caption}</div>
    </CardLink>
  );
}

export function MetaAdminOverviewPage() {
  const detail = routeApi.useSearch({ select: (search) => search.detail });
  const uvsgames = useMetaSyncStatus("uvsgames");
  const playloltcg = useMetaSyncStatus("playloltcg");
  const topdeck = useMetaSyncStatus("topdeck");
  const playriftbound = useMetaSyncStatus("playriftbound");
  const overlays = useAdminMetaOverlays();
  const corrections = useMetaEventCorrections();
  const settings = useMetaSyncSettings();
  const now = useMountedAt();

  const queries = { uvsgames, playloltcg, topdeck, playriftbound };
  const alertsBySource = new Map(
    SOURCES.map((source) => [
      source,
      sourceAlerts(source, queries[source].data, overlays.data.overlays, now),
    ]),
  );
  const alerts = SOURCES.flatMap((source) => alertsBySource.get(source) ?? []);

  const topBar = (
    <AdminPageTopBar
      title="Meta archive"
      actions={
        <RefreshCountdownButton
          onRefresh={() => {
            for (const query of Object.values(queries)) {
              void query.refetch();
            }
          }}
          isFetching={Object.values(queries).some((query) => query.isFetching)}
          dataUpdatedAt={Math.min(...Object.values(queries).map((query) => query.dataUpdatedAt))}
          intervalMs={SYNC_STATUS_POLL_MS}
        />
      }
    />
  );

  if (detail !== undefined) {
    return (
      <div className="space-y-4">
        {topBar}
        <MetaSourceDetail
          source={detail}
          status={queries[detail].data}
          alerts={alertsBySource.get(detail) ?? []}
          settings={settings.data}
          now={now}
        />
      </div>
    );
  }

  const correctionCount = corrections.data?.items.length ?? 0;
  const reviewCount = overlays.data.overlays.length + correctionCount;
  const decisionSource = SOURCES.find(
    (source) => (queries[source].data?.catalog.needsDecision ?? 0) > 0,
  );
  const needsDecision = SOURCES.reduce(
    (sum, source) => sum + (queries[source].data?.catalog.needsDecision ?? 0),
    0,
  );

  return (
    <div className="space-y-4">
      {topBar}
      <HealthCard alerts={alerts} />

      <section aria-label="Needs a decision" className="grid gap-3 sm:grid-cols-2">
        <DecisionCard
          title="Review"
          count={`${formatCount(reviewCount)}${corrections.data?.hasMore === true ? "+" : ""}`}
          caption="Contributor corrections, uploaded standings and decklists, and event changes"
          target={{ tab: "review" }}
        />
        <DecisionCard
          title="Needs a decision"
          count={formatCount(needsDecision)}
          caption="Past events that pass the auto-publish rule and have results, not published"
          target={{
            tab: "catalogue",
            source: catalogueSource(decisionSource ?? "uvsgames"),
            bucket: "needsDecision",
          }}
        />
      </section>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Sources</CardTitle>
          {settings.data !== undefined && (
            <span className="text-muted-foreground text-sm">
              {autoPublishRuleText(settings.data)}
            </span>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <AdminTable
            bare
            columns={[
              { header: "Source", cell: <SourceNameCell /> },
              { header: "Mirror refresh", width: "max-w-56", wrap: true, cell: <RefreshCell /> },
              { header: "Published", cell: <PublishedCell /> },
              { header: "Not started", cell: <NotStartedCell /> },
              { header: "Collecting results", cell: <CollectingCell /> },
              { header: "Overdue", cell: <OverdueCell /> },
              { header: "Last run", width: "max-w-56", wrap: true, cell: <LastRunCell /> },
            ]}
            data={SOURCES.map((source) => ({
              source,
              status: queries[source].data,
              alertIds: (alertsBySource.get(source) ?? []).map((alert) => alert.id),
              now,
            }))}
            getRowKey={(row) => row.source}
            actions={<SourceRunMenu />}
          />
        </CardContent>
      </Card>

      <ArchiveJobsCard />
    </div>
  );
}

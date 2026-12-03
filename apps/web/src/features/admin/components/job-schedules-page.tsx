import type { JobScheduleView } from "@openrift/shared/contracts/admin/job-schedules";
import { formatDayTime, formatRelativeTime } from "@openrift/shared/format-date";
import { Link } from "@tanstack/react-router";
import { CalendarPlusIcon, HistoryIcon, PlayIcon } from "lucide-react";
import { useState } from "react";

import { PageDescription, PageTopBarPrimaryButton } from "@/components/layout/page-top-bar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { AdminPageTopBar } from "@/features/admin/components/admin-page-top-bar";
import { JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { JobStatusBadge } from "@/features/admin/components/job-status-badge";
import {
  useDisableJobSchedule,
  useEnableSuggestedJobSchedules,
  useJobSchedules,
  useSetJobSchedule,
} from "@/features/admin/hooks/use-job-schedules";
import { useJobStarter } from "@/features/admin/hooks/use-start-job";
import { formatDuration } from "@/lib/format-duration";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function ScheduleEditor({
  initial,
  pending,
  onSave,
  onCancel,
}: {
  initial: string;
  pending: boolean;
  onSave: (schedule: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label="Cron expression"
        placeholder="0 3 * * *"
        className="w-52 font-mono"
      />
      <Button onClick={() => onSave(trimmed)} disabled={trimmed === ""} pending={pending}>
        Save
      </Button>
      <Button variant="ghost" onClick={onCancel} disabled={pending}>
        Cancel
      </Button>
    </div>
  );
}

function LastRunLine({ lastRun }: { lastRun: NonNullable<JobScheduleView["lastRun"]> }) {
  return (
    <div className="space-y-1">
      <div className="text-muted-foreground flex flex-wrap items-center gap-2">
        <JobStatusBadge status={lastRun.status} />
        <span>
          Last run <AdminInstant at={lastRun.startedAt} relative />
          {lastRun.durationMs !== null && ` · ${formatDuration(lastRun.durationMs)}`}
        </span>
      </div>
      {lastRun.status === "failed" && lastRun.errorMessage !== null && (
        <JobRunStatusMessage status="failed">{lastRun.errorMessage}</JobRunStatusMessage>
      )}
    </div>
  );
}

function JobScheduleCard({ job }: { job: JobScheduleView }) {
  const [editing, setEditing] = useState(false);
  const setSchedule = useSetJobSchedule();
  const disableSchedule = useDisableJobSchedule();
  const runNow = useJobStarter(job.kind, job.title, { viaSchedule: true });

  const isOn = job.schedule !== null;
  const busy = setSchedule.isPending || disableSchedule.isPending || runNow.isPending;

  async function handleSave(schedule: string) {
    if (await runReportedMutation(() => setSchedule.mutateAsync({ kind: job.kind, schedule }))) {
      setEditing(false);
    }
  }

  function handleEnableSuggested() {
    setSchedule.mutate({ kind: job.kind, schedule: job.suggestedSchedule });
  }

  const onActions = (
    <>
      <Button variant="outline" onClick={() => setEditing(true)} disabled={busy}>
        Edit
      </Button>
      <Button
        variant="outline"
        onClick={() => disableSchedule.mutate({ kind: job.kind })}
        disabled={busy}
        pending={disableSchedule.isPending}
      >
        Disable
      </Button>
      <Button
        pending={runNow.isPending}
        variant="outline"
        onClick={() => void runNow.start()}
        disabled={busy}
      >
        <PlayIcon />
        Run now
      </Button>
    </>
  );

  const offActions = (
    <>
      <Button
        pending={setSchedule.isPending}
        onClick={handleEnableSuggested}
        disabled={busy || !job.available}
      >
        <CalendarPlusIcon />
        Enable suggested
      </Button>
      <Button variant="ghost" onClick={() => setEditing(true)} disabled={!job.available}>
        Edit
      </Button>
    </>
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              {job.title}
              {isOn ? (
                <Badge variant="outline" className="font-mono">
                  {job.schedule}
                </Badge>
              ) : (
                <Badge variant="secondary">Off</Badge>
              )}
            </CardTitle>
            <CardDescription>{job.description}</CardDescription>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {!editing && (isOn ? onActions : offActions)}
            <Link
              to="/admin/job-runs"
              search={{ runKind: job.kind }}
              className={buttonVariants({ variant: "ghost" })}
            >
              <HistoryIcon />
              Runs
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {!job.available && job.unavailableReason !== null && (
          <p className="text-muted-foreground">{job.unavailableReason}</p>
        )}
        {editing && (
          <ScheduleEditor
            initial={job.schedule ?? job.suggestedSchedule}
            pending={setSchedule.isPending}
            onSave={(schedule) => void handleSave(schedule)}
            onCancel={() => setEditing(false)}
          />
        )}
        {!isOn && !editing && (
          <p className="text-muted-foreground">
            Suggested <span className="font-mono">{job.suggestedSchedule}</span>
          </p>
        )}
        {isOn && job.nextRun !== null && (
          <p className="text-muted-foreground">
            Next run {formatRelativeTime(job.nextRun, { compound: true })} ·{" "}
            <span className="font-mono">{formatDayTime(job.nextRun)}</span> UTC
          </p>
        )}
        {job.lastRun !== null && <LastRunLine lastRun={job.lastRun} />}
      </CardContent>
    </Card>
  );
}

export function JobSchedulesPage() {
  const { data } = useJobSchedules();
  const enableSuggested = useEnableSuggestedJobSchedules();

  const { jobs } = data;
  const allEnabled = jobs.every((job) => !job.available || job.schedule !== null);

  return (
    <div className="space-y-4">
      <AdminPageTopBar
        title="Jobs"
        actions={
          <PageTopBarPrimaryButton
            pending={enableSuggested.isPending}
            onClick={() => enableSuggested.mutate()}
            disabled={allEnabled || enableSuggested.isPending}
          >
            <CalendarPlusIcon />
            Enable all suggested
          </PageTopBarPrimaryButton>
        }
      />
      <PageDescription>
        A job runs only while it has a schedule. Expressions are five-field cron, read in UTC.
      </PageDescription>
      <div className="space-y-3">
        {jobs.map((job) => (
          <JobScheduleCard key={job.kind} job={job} />
        ))}
      </div>
    </div>
  );
}

import type { JobRunView } from "@openrift/shared/contracts/admin/job-runs";
import { CheckIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Spinner } from "@/components/ui/spinner";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { cn } from "@/lib/utils";

type JobRunLineStatus = "running" | "failed" | "succeeded";

export function JobRunStatusMessage({
  status,
  className,
  children,
}: {
  status: JobRunLineStatus;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p className={cn("text-muted-foreground flex items-center gap-1 text-sm", className)}>
      {status === "running" && <Spinner />}
      {status === "failed" && <XIcon className="text-destructive size-4 shrink-0" />}
      {status === "succeeded" && <CheckIcon className="text-success size-4 shrink-0" />}
      {children}
    </p>
  );
}

export function ErrorsList({
  errors,
  max = 5,
  className,
}: {
  errors: string[];
  max?: number;
  className?: string;
}) {
  if (errors.length === 0) {
    return null;
  }
  return (
    <ul className={cn("text-muted-foreground mt-1 ml-5 list-disc", className)}>
      {errors.slice(0, max).map((err, index) => (
        <li key={`${index}:${err}`}>{err}</li>
      ))}
      {errors.length > max && <li>...and {errors.length - max} more</li>}
    </ul>
  );
}

export function JobRunStatusLine({
  run,
  runningText,
  failedText = "Failed",
  succeededText = "Completed",
  renderSucceeded,
}: {
  run: JobRunView;
  runningText?: ReactNode;
  failedText?: string;
  succeededText?: ReactNode;
  renderSucceeded?: (run: JobRunView) => ReactNode;
}) {
  if (run.status === "running") {
    return (
      <JobRunStatusMessage status="running">
        {runningText ?? (
          <>
            Started <AdminInstant at={run.startedAt} relative />
          </>
        )}
      </JobRunStatusMessage>
    );
  }
  if (run.status === "failed") {
    return (
      <JobRunStatusMessage status="failed">{run.errorMessage ?? failedText}</JobRunStatusMessage>
    );
  }
  if (renderSucceeded) {
    return renderSucceeded(run);
  }
  return <JobRunStatusMessage status="succeeded">{succeededText}</JobRunStatusMessage>;
}

import { Alert, AlertDescription } from "@/components/ui/alert";
import { RowList } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { HistoryRow } from "@/features/admin/components/card-history-section";
import {
  RecordEmpty,
  RecordSection,
} from "@/features/catalog-workspace/components/record/record-pane";
import type {
  WorkspaceHistoryEvent,
  WorkspaceHistoryTarget,
} from "@/features/catalog-workspace/hooks/use-workspace-history";
import { useWorkspaceHistory } from "@/features/catalog-workspace/hooks/use-workspace-history";
import { useUserId } from "@/hooks/use-session";

export function WorkspaceHistorySection({
  target,
  summary,
}: {
  target: WorkspaceHistoryTarget;
  summary?: string;
}) {
  const history = useWorkspaceHistory(target);
  return (
    <RecordSection
      title="History"
      collapsible
      defaultOpen={false}
      summary={summary ?? history.summary}
    >
      <WorkspaceHistoryList
        events={history.events}
        isPending={history.isPending}
        isError={history.isError}
      />
    </RecordSection>
  );
}

function WorkspaceHistoryList({
  events,
  isPending,
  isError,
}: {
  events: readonly WorkspaceHistoryEvent[];
  isPending: boolean;
  isError: boolean;
}) {
  const userId = useUserId();
  if (isPending) {
    return <Skeleton className="h-16 w-full" />;
  }
  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>The change log could not be loaded.</AlertDescription>
      </Alert>
    );
  }
  if (events.length === 0) {
    return <RecordEmpty>Nothing has happened here yet.</RecordEmpty>;
  }
  return (
    <RowList variant="divided">
      {events.map((event) => (
        <HistoryRow key={event.id} event={event} userId={userId} context={{}} />
      ))}
    </RowList>
  );
}

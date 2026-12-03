import { formatDayTime } from "@openrift/shared/format-date";
import { pluralize } from "@openrift/shared/strings";
import type { MetaUploadSummary } from "@openrift/shared/types/api/meta";
import { ArrowRightLeftIcon, Undo2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { Disclosure } from "@/components/disclosure";
import { Heading } from "@/components/heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { MetaProviderBadge } from "@/features/admin/components/meta-overview-shared";
import { EventSuggestionRow } from "@/features/admin/components/meta-review-shared";
import {
  useMetaEventMatchSuggestions,
  useMetaEventUploads,
  useMoveMetaEventOverlay,
  useRevertMetaUpload,
} from "@/features/admin/hooks/use-admin-meta-overlays";
import { sourceProviderDisplay } from "@/features/admin/lib/meta-source-review";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function MoveTargets({ eventOverlayId }: { eventOverlayId: string }) {
  const { data, isPending } = useMetaEventMatchSuggestions(eventOverlayId);
  const move = useMoveMetaEventOverlay();

  async function handleMove(metaEventId: string, name: string): Promise<void> {
    if (!(await runReportedMutation(() => move.mutateAsync({ id: eventOverlayId, metaEventId })))) {
      return;
    }
    toast.success(`Moved to ${name}.`);
  }

  if (isPending) {
    return <Skeleton className="h-16 w-full" />;
  }
  if (data === undefined) {
    return (
      <Alert variant="destructive">
        <AlertDescription>The archive could not be searched.</AlertDescription>
      </Alert>
    );
  }
  if (data.suggestions.length === 0) {
    return (
      <Empty>
        <EmptyDescription>
          No other published event within {data.windowDays} days looks like this upload.
        </EmptyDescription>
      </Empty>
    );
  }
  return (
    <ul className="space-y-1">
      {data.suggestions.map((suggestion) => (
        <li key={suggestion.metaEventId}>
          <EventSuggestionRow suggestion={suggestion}>
            <Button
              size="sm"
              variant="outline"
              disabled={move.isPending}
              onClick={() => {
                void handleMove(suggestion.metaEventId, suggestion.name);
              }}
            >
              <ArrowRightLeftIcon />
              Move here
            </Button>
          </EventSuggestionRow>
        </li>
      ))}
    </ul>
  );
}

function UploadCard({ upload }: { upload: MetaUploadSummary }) {
  const [moveOpen, setMoveOpen] = useState(false);
  const revert = useRevertMetaUpload();
  const provider = sourceProviderDisplay(upload.provider);
  const summary = `${upload.acceptedPlayers} applied, ${upload.pendingPlayers} waiting in Review, ${upload.mintedPlayers} standings ${pluralize(upload.mintedPlayers, "row")} added by it.`;

  async function handleRevert(): Promise<void> {
    const result = await revert.mutateAsync({
      provider: upload.provider,
      externalId: upload.externalId,
    });
    toast.success(`Reverted ${result.players} standings ${pluralize(result.players, "row")}.`);
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <MetaProviderBadge provider={upload.provider} />
        <span className="text-muted-foreground font-mono text-sm">{upload.externalId}</span>
        <Badge variant={upload.status === "accepted" ? "default" : "outline"}>
          {upload.status}
        </Badge>
        {upload.acceptedAt !== null && (
          <span className="text-muted-foreground text-sm tabular-nums">
            {formatDayTime(upload.acceptedAt)}
          </span>
        )}
      </div>

      <p className="text-muted-foreground text-sm">{summary}</p>

      <ConfirmActionButton
        title={`Revert the ${provider.label} upload?`}
        description="Every change this file made is rejected: the fields it set go back to the sources and the standings rows it added are removed. The file can be corrected and uploaded again."
        confirmLabel="Revert"
        onConfirm={handleRevert}
      >
        <Undo2Icon />
        Revert this upload
      </ConfirmActionButton>

      <Disclosure title="Move to another event" onOpenChange={setMoveOpen}>
        {moveOpen && <MoveTargets eventOverlayId={upload.eventOverlayId} />}
      </Disclosure>
    </div>
  );
}

export function MetaEventUploadsPanel({ eventId }: { eventId: string }) {
  const { data } = useMetaEventUploads(eventId);
  const uploads = data?.uploads ?? [];
  if (uploads.length === 0) {
    return null;
  }

  return (
    <section className="space-y-2 p-4">
      <Heading level={2}>Uploads</Heading>
      <div className="space-y-2">
        {uploads.map((upload) => (
          <UploadCard key={upload.eventOverlayId} upload={upload} />
        ))}
      </div>
    </section>
  );
}

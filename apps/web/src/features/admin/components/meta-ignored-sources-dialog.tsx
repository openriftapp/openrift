import { Undo2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { AdminInstant } from "@/features/admin/components/admin-instant";
import { JobRunStatusMessage } from "@/features/admin/components/job-run-status-line";
import { MetaProviderBadge } from "@/features/admin/components/meta-overview-shared";
import type { IgnoredMetaSourcePlayer } from "@/features/admin/hooks/use-admin-meta-overlays";
import {
  useAdminMetaIgnoredSources,
  useUnignoreMetaSourcePlayer,
} from "@/features/admin/hooks/use-admin-meta-overlays";

export function MetaIgnoredSourcesDialog({ onClose }: { onClose: () => void }) {
  const { data, isPending } = useAdminMetaIgnoredSources();
  const unignorePlayer = useUnignoreMetaSourcePlayer();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ignored players</DialogTitle>
          <DialogDescription>
            An ignored player is left out of one event on every refresh and upload.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto">
          {isPending && <JobRunStatusMessage status="running">Loading…</JobRunStatusMessage>}
          {data?.players.length === 0 && (
            <Empty>
              <EmptyDescription>No player is ignored.</EmptyDescription>
            </Empty>
          )}
          {data !== undefined && data.players.length > 0 && (
            <RowList>
              {data.players.map((row: IgnoredMetaSourcePlayer) => (
                <RowListItem
                  key={`${row.provider}\n${row.eventExternalId}\n${row.externalId}`}
                  className="justify-between"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <MetaProviderBadge provider={row.provider} />
                    <span className="truncate font-mono text-sm">
                      {row.eventExternalId} / {row.externalId}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <AdminInstant at={row.createdAt} className="text-muted-foreground text-sm" />
                    <Button
                      variant="ghost"
                      size="sm"
                      className="-mr-2.5"
                      disabled={unignorePlayer.isPending}
                      onClick={() =>
                        unignorePlayer.mutate({
                          provider: row.provider,
                          eventExternalId: row.eventExternalId,
                          externalId: row.externalId,
                        })
                      }
                    >
                      <Undo2Icon />
                      Restore
                    </Button>
                  </div>
                </RowListItem>
              ))}
            </RowList>
          )}
        </div>

        <DialogFooter>
          <DialogCancel>Close</DialogCancel>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

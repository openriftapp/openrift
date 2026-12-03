import { enumLabel } from "@openrift/shared/enum-label";
import { formatDayTimeLocal } from "@openrift/shared/format-date";
import { useNavigate } from "@tanstack/react-router";

import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { DeckCheckInfoCardSkeleton } from "@/features/tournaments/components/deck-check-skeletons";
import { PlayerDeckSourceForm } from "@/features/tournaments/components/player-deck-source-form";
import type { DeckSourceInput } from "@/features/tournaments/components/player-deck-source-form";
import {
  usePreviewTournamentDeck,
  useSubmitTournamentDeck,
  useTournamentSubmissionPage,
} from "@/features/tournaments/hooks/use-deck-check-player";
import { useDeckFormatList } from "@/hooks/use-enums";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function PlayerSubmitDeckSection({ token }: { token: string }) {
  const { data, isPending, isError } = useTournamentSubmissionPage(token);
  const submitDeck = useSubmitTournamentDeck();
  const preview = usePreviewTournamentDeck();
  const navigate = useNavigate();
  const { labels: formatLabels } = useDeckFormatList();

  if (isPending) {
    return (
      <div className="flex flex-col gap-4">
        <DeckCheckInfoCardSkeleton />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-9 w-32" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyDescription>{m.tournaments_submit_link_invalid()}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  // Local time zone is safe only because this route is `data-only`.
  const closesAt = data.submissionsCloseAt ? formatDayTimeLocal(data.submissionsCloseAt) : null;
  const linkedState = data.linkedEntry?.state;
  const blockedMessage = data.leftEvent
    ? m.tournaments_submit_left_event()
    : linkedState === "withdrawn"
      ? m.tournaments_submit_blocked_withdrawn()
      : linkedState === "approved"
        ? m.tournaments_submit_blocked_approved()
        : linkedState === "checked"
          ? m.tournaments_submit_blocked_checked()
          : data.linkedEntry && !data.linkedEntry.canReplace
            ? m.tournaments_submit_blocked_locked()
            : null;

  const submit = async (input: DeckSourceInput) => {
    let result: Awaited<ReturnType<typeof submitDeck.mutateAsync>> | undefined;
    const ok = await runReportedMutation(async () => {
      result = await submitDeck.mutateAsync({ token, ...input });
    });
    if (ok && result?.entryId) {
      void navigate({ to: "/tournaments/$id/my-deck", params: { id: result.tournamentId } });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-1 p-4">
        <SectionHeading>{m.tournaments_submit_heading()}</SectionHeading>
        <p className="text-muted-foreground text-sm">
          {m.tournaments_submit_format({ format: enumLabel(formatLabels, data.format) })}
        </p>
        {data.allowedSets && data.allowedSets.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            {m.tournaments_submit_allowed_sets({ sets: data.allowedSets.join(", ") })}
          </p>
        ) : null}
        {closesAt ? (
          <p className="text-muted-foreground text-sm">
            {m.tournaments_submit_closes_at({ time: closesAt })}
          </p>
        ) : null}
      </Card>

      {blockedMessage ? (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{blockedMessage}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : data.submissionsOpen ? (
        <>
          {data.linkedEntry ? (
            <p className="text-muted-foreground text-sm">{m.tournaments_submit_replace_note()}</p>
          ) : null}
          <PlayerDeckSourceForm
            submitLabel={
              data.linkedEntry
                ? m.tournaments_submit_replace_my_deck()
                : m.tournaments_submit_submit_deck()
            }
            isSubmitting={submitDeck.isPending}
            error={submitDeck.error}
            onSubmit={(input) => void submit(input)}
            onPreview={(input) => preview.mutate({ token, ...input })}
            preview={preview.data ?? null}
            isPreviewing={preview.isPending}
            initialAllowDeckPublishing={data.linkedEntry?.allowDeckPublishing ?? true}
            initialAllowNameSharing={data.linkedEntry?.allowNameSharing ?? true}
            initialAllowRiotIdSharing={data.linkedEntry?.allowRiotIdSharing ?? true}
          />
        </>
      ) : (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>{m.tournaments_submit_closed()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}

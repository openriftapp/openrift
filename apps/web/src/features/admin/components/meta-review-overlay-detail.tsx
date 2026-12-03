import { enumLabel } from "@openrift/shared/enum-label";
import { pluralize } from "@openrift/shared/strings";
import type { MetaOverlayQueueRow } from "@openrift/shared/types/api/meta";
import { ArchiveXIcon, CheckIcon, LinkIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";

import { ConfirmActionButton } from "@/components/confirm-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { SectionHeading } from "@/components/ui/section-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { MetaCardNamePicker } from "@/features/admin/components/meta-card-name-picker";
import { MetaEventSearchPicker } from "@/features/admin/components/meta-event-search-picker";
import {
  EventSuggestionRow,
  FieldChangeList,
  PlayerSuggestionRow,
} from "@/features/admin/components/meta-review-shared";
import { MetaStandingsRowPicker } from "@/features/admin/components/meta-standings-row-picker";
import { MetaSubmissionResolve } from "@/features/admin/components/meta-submission-resolve";
import {
  useIgnoreMetaSourceEvent,
  useIgnoreMetaSourcePlayer,
  useLinkMetaPlayerOverlay,
  useMetaEventMatchSuggestions,
  useMetaPlayerMatchSuggestions,
} from "@/features/admin/hooks/use-admin-meta-overlays";
import { useMetaSubmissionForPlayerOverlay } from "@/features/admin/hooks/use-admin-meta-submissions";
import { reviewFieldLabel, reviewFieldValue } from "@/features/admin/lib/meta-review-queue";
import {
  sourceDismissTarget,
  sourceProviderDisplay,
} from "@/features/admin/lib/meta-source-review";
import { useZoneOrder } from "@/hooks/use-enums";
import { runReportedMutation } from "@/lib/run-reported-mutation";

/** Pass `dropped` and `onToggle` together for an accept's claim picker; omit both for a read-only list. */
export function OverlayChanges({
  changes,
  dropped,
  onToggle,
}: {
  changes: MetaOverlayQueueRow["changes"];
  dropped?: ReadonlySet<string>;
  onToggle?: (field: string) => void;
}) {
  const real = changes.filter((change) => change.from !== change.to);
  if (real.length === 0) {
    return (
      <Empty>
        <EmptyDescription>No field changes.</EmptyDescription>
      </Empty>
    );
  }
  return (
    <FieldChangeList
      rows={real.map((change) => ({
        field: change.field,
        label: reviewFieldLabel(change.field),
        from: reviewFieldValue(change.field, change.from),
        to: reviewFieldValue(change.field, change.to),
      }))}
      dropped={dropped}
      onToggle={onToggle}
    />
  );
}

function ZoneLines({ cards }: { cards: MetaOverlayQueueRow["cards"] }) {
  const { zoneOrder, zoneLabels } = useZoneOrder();
  const byZone = Map.groupBy(cards, (card) => card.zone);
  const zones = [
    ...zoneOrder.filter((zone) => byZone.has(zone)),
    ...[...byZone.keys()].filter((zone) => !(zoneOrder as string[]).includes(zone)),
  ];

  return (
    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {zones.map((zone) => {
        const lines = byZone.get(zone) ?? [];
        const copies = lines.reduce((sum, card) => sum + card.quantity, 0);
        return (
          <section key={zone} className="flex flex-col gap-2">
            <SectionHeading as="h3" size="sm">
              {enumLabel(zoneLabels, zone)} · {copies}
            </SectionHeading>
            <ul className="space-y-0.5 text-sm">
              {lines.map((card) => (
                <li key={card.lineNumber} className="flex items-baseline gap-2">
                  <span className="text-muted-foreground w-5 shrink-0 tabular-nums">
                    {card.quantity}×
                  </span>
                  <span className={card.cardId === null ? "text-destructive" : undefined}>
                    {card.cardName}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function OverlayCardLines({ overlay }: { overlay: MetaOverlayQueueRow }) {
  if (overlay.cards.length === 0) {
    return null;
  }
  const copies = overlay.cards.reduce((sum, card) => sum + card.quantity, 0);
  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-2">
        <span className="font-medium">Decklist</span>
        <span className="text-muted-foreground text-sm">
          {copies} {pluralize(copies, "card")}
          {overlay.unresolvedNames.length === 0 && " · every name resolved"}
        </span>
      </div>
      {overlay.unresolvedNames.length > 0 && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground flex items-start gap-1.5">
            <TriangleAlertIcon className="text-warning mt-0.5 size-4 shrink-0" />
            <span>
              {overlay.unresolvedNames.length} {pluralize(overlay.unresolvedNames.length, "card")}{" "}
              match nothing in the catalog, so no deck is attached until they do.
            </span>
          </p>
          <ul className="space-y-1">
            {overlay.unresolvedNames.map((name) => (
              <li key={name} className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{name}</span>
                <MetaCardNamePicker name={name} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <ZoneLines cards={overlay.cards} />
    </div>
  );
}

export function EventMatches({
  overlayId,
  busy,
  onAcceptInto,
}: {
  overlayId: string;
  busy: boolean;
  onAcceptInto: (metaEventId: string) => void;
}) {
  const { data, isPending } = useMetaEventMatchSuggestions(overlayId);

  if (isPending) {
    return <Skeleton className="h-16 w-full" />;
  }
  if (data === undefined) {
    return null;
  }
  const [best] = data.suggestions;

  return (
    <div className="space-y-2">
      {best === undefined ? (
        <Empty>
          <EmptyDescription>
            No published event within {data.windowDays} {pluralize(data.windowDays, "day")} looks
            like this one.
          </EmptyDescription>
        </Empty>
      ) : (
        <EventSuggestionRow
          suggestion={best}
          className="bg-warning-soft rounded-md px-3 py-2 text-sm"
        >
          <Button
            size="sm"
            variant={best.isExact ? "default" : "outline"}
            disabled={busy}
            className="ml-auto"
            onClick={() => {
              onAcceptInto(best.metaEventId);
            }}
          >
            <CheckIcon />
            Merge into this event
          </Button>
        </EventSuggestionRow>
      )}
      <MetaEventSearchPicker
        disabled={busy}
        onPick={(metaEventId) => {
          onAcceptInto(metaEventId);
        }}
      />
    </div>
  );
}

export function PlayerMatches({ overlay }: { overlay: MetaOverlayQueueRow }) {
  const linked = overlay.metaEventPlayerId !== null;
  const { data, isPending } = useMetaPlayerMatchSuggestions(overlay.id);
  const link = useLinkMetaPlayerOverlay();
  const suggestions = data?.suggestions ?? [];

  async function handleLink(metaEventPlayerId: string, playerName: string): Promise<void> {
    if (
      !(await runReportedMutation(() => link.mutateAsync({ id: overlay.id, metaEventPlayerId })))
    ) {
      return;
    }
    toast.success(`Linked to ${playerName}.`);
  }

  return (
    <div className="space-y-2">
      <span className="font-medium">Standings row</span>
      <p className="text-muted-foreground text-sm">
        {linked
          ? "Linked. Pick another row to move it."
          : "Pick the standings row this entry describes. Without one, applying adds a second row."}
      </p>
      {isPending && <Skeleton className="h-16 w-full" />}
      {data !== undefined && suggestions.length === 0 && !linked && (
        <Empty>
          <EmptyDescription>
            No standings row in this event shares this entry&apos;s name or its finish.
          </EmptyDescription>
        </Empty>
      )}
      {suggestions.length > 0 && (
        <ul className="space-y-1 rounded-md border px-3 py-2 text-sm">
          {suggestions.map((suggestion) => (
            <li key={suggestion.metaEventPlayerId}>
              <PlayerSuggestionRow
                suggestion={suggestion}
                exact={suggestion.isExact && !suggestion.isCurrent}
                badge={suggestion.isCurrent && <Badge>linked</Badge>}
              >
                {!suggestion.isCurrent && (
                  <Button
                    size="sm"
                    variant={suggestion.isExact && !linked ? "default" : "outline"}
                    className="ml-auto"
                    disabled={link.isPending}
                    onClick={() => {
                      void handleLink(suggestion.metaEventPlayerId, suggestion.playerName);
                    }}
                  >
                    <LinkIcon />
                    Link to this entry
                  </Button>
                )}
              </PlayerSuggestionRow>
            </li>
          ))}
        </ul>
      )}
      {overlay.metaEventId !== null && (
        <MetaStandingsRowPicker
          metaEventId={overlay.metaEventId}
          currentPlayerId={overlay.metaEventPlayerId}
          disabled={link.isPending}
          onPick={(metaEventPlayerId, playerName) => {
            void handleLink(metaEventPlayerId, playerName);
          }}
        />
      )}
    </div>
  );
}

export function DismissSourceKey({ overlay }: { overlay: MetaOverlayQueueRow }) {
  const ignoreEvent = useIgnoreMetaSourceEvent();
  const ignorePlayer = useIgnoreMetaSourcePlayer();
  const target = sourceDismissTarget(overlay);

  if (target === null) {
    return null;
  }

  const description =
    target.kind === "event"
      ? `Every refresh and upload skips "${target.externalId}" from now on. Restore it in the Mirror under Rejected.`
      : `Every refresh and upload skips "${target.externalId}" in event "${target.eventExternalId}" from now on. Restore it under Ignored players.`;

  async function dismiss(): Promise<void> {
    if (target === null) {
      return;
    }
    if (target.kind === "event") {
      await ignoreEvent.mutateAsync({
        provider: target.provider,
        externalId: target.externalId,
      });
      return;
    }
    await ignorePlayer.mutateAsync({
      provider: target.provider,
      eventExternalId: target.eventExternalId,
      externalId: target.externalId,
    });
  }

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
      <span>{sourceProviderDisplay(target.provider).label}</span>
      <span className="font-mono">{target.externalId}</span>
      <ConfirmActionButton
        title={target.kind === "event" ? "Reject this event at its source?" : "Ignore this player?"}
        description={description}
        confirmLabel={target.kind === "event" ? "Reject" : "Ignore"}
        onConfirm={dismiss}
        disabled={ignoreEvent.isPending || ignorePlayer.isPending}
        trigger={<Button variant="link-muted" size="sm" />}
      >
        <ArchiveXIcon />
        {target.kind === "event" ? "Reject at the source" : "Ignore this player"}
      </ConfirmActionButton>
    </div>
  );
}

export function SubmissionLedger({ overlay }: { overlay: MetaOverlayQueueRow }) {
  const isPerson = overlay.provider === null;
  const { data } = useMetaSubmissionForPlayerOverlay(overlay.id, isPerson);
  const submission = data?.submission ?? null;
  if (submission === null) {
    return null;
  }
  return (
    <div className="pt-4">
      <MetaSubmissionResolve submission={submission} playerOverlayId={overlay.id} />
    </div>
  );
}

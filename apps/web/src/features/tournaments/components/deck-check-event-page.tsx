import { ParaglideMessage } from "@inlang/paraglide-js-react";
import { enumLabel } from "@openrift/shared/enum-label";
import { matchesTextQuery } from "@openrift/shared/search-fold";
import type { DeckCheckEntrySummaryResponse } from "@openrift/shared/types/api/deck-check";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  BanIcon,
  CheckIcon,
  EllipsisVerticalIcon,
  LayersIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageTopBarPrimaryButton } from "@/components/layout/page-top-bar";
import { PROSE_MARKUP } from "@/components/message-markup";
import { SaveError } from "@/components/save-error";
import { SearchInput } from "@/components/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardLinkVariants } from "@/components/ui/card-link";
import { CardRow } from "@/components/ui/card-list";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DeckCheckListSkeleton } from "@/features/tournaments/components/deck-check-skeletons";
import { DeckCheckStateBadge } from "@/features/tournaments/components/deck-check-state-badge";
import {
  useCreateTournamentDeckCheckEntry,
  useDeleteTournamentDeckCheckEntry,
  useSetTournamentDeckCheckEntryState,
  useTournamentDeckCheckEntries,
} from "@/features/tournaments/hooks/use-tournament-deck-check";
import { useTournamentParticipants } from "@/features/tournaments/hooks/use-tournaments";
import { parseDeckPaste } from "@/features/tournaments/lib/deck-check-manual-entry";
import { participantName } from "@/features/tournaments/lib/participant-name";
import {
  compareParticipantsForList,
  participantStatusLabels,
} from "@/features/tournaments/lib/tournament-display";
import { useZoneOrder } from "@/hooks/use-enums";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

/** Actionable entries first: submissions to review, then drafts, then done. */
const STATE_ORDER: Record<DeckCheckEntrySummaryResponse["state"], number> = {
  submitted: 0,
  editable: 1,
  approved: 2,
  checked: 3,
  withdrawn: 4,
};

/** Polls so all judges share state. */
export function TournamentDeckCheckEntries({
  tournamentId,
  canManage,
}: {
  tournamentId: string;
  /** Host / organizer: may add players by hand. */
  canManage: boolean;
}) {
  const { data: detail, isError, refetch } = useTournamentDeckCheckEntries(tournamentId);
  const [search, setSearch] = useState("");

  if (!detail && isError) {
    return (
      <EmptyState
        className="py-12"
        icon={TriangleAlertIcon}
        title={m.tournaments_deck_check_entries_unavailable_title()}
        description={m.common_error_generic()}
      >
        <Button variant="outline" onClick={() => void refetch()}>
          {m.common_retry()}
        </Button>
      </EmptyState>
    );
  }

  if (!detail) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-full max-w-xs" />
        <DeckCheckListSkeleton count={5} />
      </div>
    );
  }

  const { event, entries } = detail;
  const visible = entries
    .filter((entry) => matchesTextQuery(search, [participantName(entry.playerName)]))
    .toSorted(
      (a, b) =>
        Number(b.unlockRequestedAt !== null) - Number(a.unlockRequestedAt !== null) ||
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        participantName(a.playerName).localeCompare(participantName(b.playerName)),
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder={m.tournaments_deck_check_search_players()}
          aria-label={m.tournaments_deck_check_search_players()}
          className="w-full max-w-xs"
        />
        <p className="text-muted-foreground text-sm">
          {m.tournaments_deck_check_counts_summary({
            approved: event.approvedCount,
            checked: event.checkedCount,
            total: event.entryCount,
          })}
        </p>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          icon={LayersIcon}
          title={m.tournaments_deck_check_no_decks_title()}
          description={m.tournaments_deck_check_no_decks_description()}
        />
      ) : visible.length === 0 ? (
        <Empty>
          <EmptyDescription>{m.tournaments_deck_check_no_player_matches()}</EmptyDescription>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((entry) => (
            <EntryRow
              key={entry.id}
              tournamentId={tournamentId}
              entry={entry}
              canManage={canManage}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export function TournamentDeckCheckAddButton({ tournamentId }: { tournamentId: string }) {
  const { data: detail } = useTournamentDeckCheckEntries(tournamentId);
  const [addOpen, setAddOpen] = useState(false);
  const takenParticipantIds = new Set(
    (detail?.entries ?? [])
      .map((entry) => entry.participantId)
      .filter((id): id is string => id !== null),
  );

  return (
    <>
      <PageTopBarPrimaryButton
        title={m.tournaments_deck_check_add_deck_title_attr()}
        onClick={() => setAddOpen(true)}
      >
        <PlusIcon />
        {m.tournaments_deck_check_add_deck()}
      </PageTopBarPrimaryButton>
      <AddDeckDialog
        tournamentId={tournamentId}
        takenParticipantIds={takenParticipantIds}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
    </>
  );
}

function CheckedProgressChip({ verified, total }: { verified: number; total: number }) {
  if (total === 0) {
    return null;
  }
  const done = verified === total;
  return (
    <Badge
      variant={done ? "success" : verified > 0 ? "warning" : "neutral"}
      className="tabular-nums"
      title={m.tournaments_deck_check_progress_title({ verified, total })}
    >
      {done ? <CheckIcon /> : null}
      {verified} / {total}
    </Badge>
  );
}

function EntryRow({
  tournamentId,
  entry,
  canManage,
}: {
  tournamentId: string;
  entry: DeckCheckEntrySummaryResponse;
  /** Host / organizer: gets the row's withdraw / restore / delete menu. */
  canManage: boolean;
}) {
  // The owning participant has left the event: flag the deck so a judge isn't
  // checking a list for someone who is out. The entry's own state is untouched.
  const participantInactive =
    entry.participantStatus === "dropped" || entry.participantStatus === "no_show";
  return (
    <CardRow className={cn(cardLinkVariants(), "gap-3")}>
      <Link
        to="/tournaments/$id/decks/$entryId"
        params={{ id: tournamentId, entryId: entry.id }}
        className={cn(
          "flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap",
          participantInactive && "opacity-60",
        )}
      >
        <span className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-0">
          <span
            className={cn(
              "min-w-0 truncate font-medium",
              entry.state === "withdrawn" && "line-through",
            )}
          >
            {participantName(entry.playerName)}
          </span>
          {entry.source === "api" ? (
            <Badge variant="outline" title={m.tournaments_deck_check_source_api_title()}>
              API
            </Badge>
          ) : null}
          {entry.source === "self" ? (
            <Badge variant="outline" title={m.tournaments_deck_check_source_self_title()}>
              {m.tournaments_deck_check_source_self_badge()}
            </Badge>
          ) : null}
        </span>
        {entry.state === "editable" ? null : (
          <CheckedProgressChip verified={entry.verifiedCopyCount} total={entry.copyCount} />
        )}
        {entry.unlockRequestedAt ? (
          <Badge variant="destructive" title={m.tournaments_deck_check_unlock_badge_title()}>
            {m.tournaments_deck_check_unlock_requested()}
          </Badge>
        ) : null}
        {entry.changedSinceReview ? (
          <Badge variant="destructive">{m.tournaments_deck_check_changed_since_review()}</Badge>
        ) : null}
        {entry.unmatchedLineCount > 0 ? (
          <Badge variant="secondary">
            {m.tournaments_deck_check_unmatched_count({ count: entry.unmatchedLineCount })}
          </Badge>
        ) : null}
        {participantInactive && entry.participantStatus ? (
          <Badge variant="neutral" title={m.tournaments_deck_check_participant_left_title()}>
            {participantStatusLabels()[entry.participantStatus]}
          </Badge>
        ) : (
          <DeckCheckStateBadge
            state={entry.state}
            reviewOutcome={entry.reviewOutcome}
            audience="staff"
          />
        )}
      </Link>
      {canManage ? <EntryRowMenu tournamentId={tournamentId} entry={entry} /> : null}
    </CardRow>
  );
}

function EntryRowMenu({
  tournamentId,
  entry,
}: {
  tournamentId: string;
  entry: DeckCheckEntrySummaryResponse;
}) {
  const setState = useSetTournamentDeckCheckEntryState();
  const deleteEntry = useDeleteTournamentDeckCheckEntry();
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function handleDelete() {
    if (
      await runReportedMutation(() => deleteEntry.mutateAsync({ tournamentId, entryId: entry.id }))
    ) {
      setDeleteOpen(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              aria-label={m.tournaments_deck_check_row_actions({
                name: participantName(entry.playerName),
              })}
            />
          }
        >
          <EllipsisVerticalIcon className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {entry.state === "withdrawn" ? (
            <DropdownMenuItem
              disabled={setState.isPending}
              onClick={() =>
                setState.mutate({ tournamentId, entryId: entry.id, state: "submitted" })
              }
            >
              <RotateCcwIcon className="size-4" />
              {m.tournaments_deck_check_restore_entry()}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={setState.isPending}
              onClick={() =>
                setState.mutate({ tournamentId, entryId: entry.id, state: "withdrawn" })
              }
            >
              <BanIcon className="size-4" />
              {m.tournaments_deck_check_withdraw()}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
            <Trash2Icon className="size-4" />
            {m.tournaments_deck_check_delete_entry()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmActionDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={m.tournaments_deck_check_delete_entry_title()}
        description={m.tournaments_deck_check_delete_entry_description()}
        confirmLabel={m.common_delete()}
        isPending={deleteEntry.isPending}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}

function AddDeckDialog({
  tournamentId,
  takenParticipantIds,
  open,
  onOpenChange,
}: {
  tournamentId: string;
  takenParticipantIds: Set<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { zoneLabels } = useZoneOrder();
  const navigate = useNavigate();
  const createEntry = useCreateTournamentDeckCheckEntry();
  const { data: participants } = useTournamentParticipants(tournamentId);
  const [participantId, setParticipantId] = useState("");
  const [decklist, setDecklist] = useState("");

  const available = participants.items
    .filter(
      (participant) =>
        (participant.status === "active" || participant.status === "invited") &&
        !takenParticipantIds.has(participant.id),
    )
    .toSorted(compareParticipantsForList);
  const rosterItems = available.map((participant) => ({
    value: participant.id,
    label: `${participantName(participant.displayName)} (${participantStatusLabels()[participant.status]})`,
  }));

  const parsed = parseDeckPaste(decklist);
  const warnings = decklist.trim() === "" ? [] : parsed.warnings;
  const listCards = parsed.kind === "list" ? parsed.cards : [];
  const perZone = [...Map.groupBy(listCards, (card) => card.section).entries()].map(
    ([section, cards]) => ({
      section,
      copies: cards.reduce((sum, card) => sum + card.quantity, 0),
    }),
  );

  const reset = () => {
    setParticipantId("");
    setDecklist("");
  };

  const handleSubmit = async () => {
    if (!participantId) {
      return;
    }
    const source = parsed.kind === "code" ? { deckCode: parsed.deckCode } : { cards: parsed.cards };
    if (
      !(await runReportedMutation(() =>
        createEntry.mutateAsync({ tournamentId, participantId, ...source }),
      ))
    ) {
      return;
    }
    toast.success(m.tournaments_deck_check_deck_added_toast());
    reset();
    onOpenChange(false);
    void navigate({
      to: "/tournaments/$id/decks",
      params: { id: tournamentId },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          reset();
          createEntry.reset();
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent>
        <DialogForm onSubmit={() => void handleSubmit()}>
          <DialogHeader>
            <DialogTitle>{m.tournaments_deck_check_add_deck_dialog_title()}</DialogTitle>
            <DialogDescription>
              {m.tournaments_deck_check_add_deck_dialog_description()}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              {rosterItems.length === 0 ? (
                <>
                  <FieldTitle>{m.tournaments_deck_check_participant_label()}</FieldTitle>
                  <p className="text-muted-foreground text-sm">
                    {m.tournaments_deck_check_no_participants_without_deck()}
                  </p>
                </>
              ) : (
                <>
                  <FieldLabel htmlFor="manual-entry-participant">
                    {m.tournaments_deck_check_participant_label()}
                  </FieldLabel>
                  <SimpleSelect
                    id="manual-entry-participant"
                    items={rosterItems}
                    value={participantId}
                    onChange={setParticipantId}
                    label={m.tournaments_deck_check_participant_label()}
                    placeholder={m.tournaments_deck_check_choose_participant()}
                    className="w-full"
                  />
                </>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="manual-entry-decklist">
                {m.tournaments_deck_check_decklist_label()}
              </FieldLabel>
              <Textarea
                id="manual-entry-decklist"
                value={decklist}
                onChange={(event) => setDecklist(event.target.value)}
                rows={10}
                className="font-mono"
                placeholder={m.tournaments_deck_check_decklist_placeholder()}
              />
              <FieldDescription>
                <ParaglideMessage
                  message={m.tournaments_deck_check_manual_format}
                  markup={PROSE_MARKUP}
                />
              </FieldDescription>
              {parsed.totalCopies > 0 ? (
                <FieldDescription>
                  {[
                    m.common_copies({ count: parsed.totalCopies }),
                    ...perZone.map(
                      ({ section, copies }) => `${enumLabel(zoneLabels, section)} ${copies}`,
                    ),
                  ].join(" · ")}
                </FieldDescription>
              ) : null}
              {warnings.map((warning) => (
                <FieldError key={warning} role="status">
                  {warning}
                </FieldError>
              ))}
            </Field>
          </div>
          <SaveError error={createEntry.error} />
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={!participantId} pending={createEntry.isPending}>
              {m.tournaments_deck_check_add_deck()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

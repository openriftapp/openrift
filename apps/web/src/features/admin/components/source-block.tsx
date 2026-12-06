import { getOrientation } from "@openrift/shared/card-orientation";
import type { AcceptPairedSide } from "@openrift/shared/contracts/admin/card-mutations";
import { pluralize } from "@openrift/shared/strings";
import type {
  AdminCardDetailResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";
import { WellKnown } from "@openrift/shared/well-known";
import type { ReactNode } from "react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AttentionChangeList } from "@/features/admin/components/attention-change-list";
import { CandidateSideSearch } from "@/features/admin/components/candidate-side-search";
import { MissingFieldsDialog } from "@/features/admin/components/missing-fields-dialog";
import { PrintingImageBox } from "@/features/admin/components/printing-image-box";
import { PrintingTargetMenu } from "@/features/admin/components/printing-target-menu";
import { SideSearch } from "@/features/admin/components/side-search";
import {
  useAcceptPrintingGroup,
  useCheckAllCandidatePrintings,
  useCheckCandidateCards,
  useLinkCandidatePrintings,
} from "@/features/admin/hooks/use-admin-card-mutations";
import { adminKeys } from "@/features/admin/lib/admin-query-keys";
import type {
  AttentionSourceBlock,
  AttentionSourceEntry,
} from "@/features/admin/lib/attention-items";
import {
  unlinkedCandidatesForSource,
  unlinkedGroupCandidates,
} from "@/features/admin/lib/candidate-groups";
import type { AddStep, PendingAdd, PairedPick } from "@/features/admin/lib/pair-add-steps";
import {
  confirmAddStep,
  pairedSideMissing,
  startAddStep,
} from "@/features/admin/lib/pair-add-steps";
import type { PrintingFieldOverrides } from "@/features/admin/lib/printing-fields";
import {
  buildPrintingFieldsFromCandidate,
  candidateRowSummary,
} from "@/features/admin/lib/printing-fields";
import { useValueLabels } from "@/features/catalog-workspace/hooks/use-value-labels";
import { adminPrintingLabel } from "@/features/catalog-workspace/lib/variant-facts";
import { runReportedMutation } from "@/lib/run-reported-mutation";

function summaryText(changedFields: number, newPrintings: number): string {
  const parts: string[] = [];
  if (changedFields > 0) {
    parts.push(`${changedFields} differ`);
  }
  if (newPrintings > 0) {
    parts.push(`${newPrintings} new ${pluralize(newPrintings, "printing")}`);
  }
  return parts.length === 0 ? "nothing differs" : parts.join(" · ");
}

interface SourceBlockProps {
  detail: AdminCardDetailResponse;
  block: AttentionSourceBlock;
  cardSlug: string;
  onOpenPrinting?: (printingId: string) => void;
  renderUnlinked?: (candidateCardId: string) => ReactNode;
}

export function SourceBlock({
  detail,
  block,
  cardSlug,
  onOpenPrinting,
  renderUnlinked,
}: SourceBlockProps) {
  const scope = [adminKeys.cards.detail(cardSlug), adminKeys.reviewQueue];
  const checkCards = useCheckCandidateCards(scope);
  const checkPrintings = useCheckAllCandidatePrintings(scope);
  const acceptPrintingGroup = useAcceptPrintingGroup([
    adminKeys.cards.details,
    adminKeys.reviewQueue,
  ]);
  const linkCandidatePrintings = useLinkCandidatePrintings(scope);
  const [pendingAdd, setPendingAdd] = useState<PendingAdd | null>(null);
  const [pairingId, setPairingId] = useState<string | null>(null);

  const isPending = checkCards.isPending || checkPrintings.isPending;
  const cardId = detail.card?.id;
  const landscape = getOrientation(detail.card?.types ?? []) === "landscape";
  const isSingle = block.entries.length === 1;
  const candidateCardIds = new Set(block.candidateCardIds);
  const uncheckedPrintingIds = detail.candidatePrintings
    .filter(
      (candidate) =>
        candidateCardIds.has(candidate.candidateCardId) && candidate.checkedAt === null,
    )
    .map((candidate) => candidate.id);
  const valueLabels = useValueLabels();
  const printingTargets = detail.printings.map((printing) => ({
    id: printing.id,
    label: adminPrintingLabel(printing, valueLabels),
  }));

  async function markChecked() {
    await runReportedMutation(() =>
      Promise.all([
        cardId !== undefined && block.candidateCardIds.length > 0
          ? checkCards.mutateAsync({ cardId, candidateCardIds: [...block.candidateCardIds] })
          : null,
        uncheckedPrintingIds.length > 0
          ? checkPrintings.mutateAsync({ extraIds: uncheckedPrintingIds })
          : null,
      ]),
    );
  }

  function addPrinting(
    candidate: CandidatePrintingResponse,
    overrides?: PrintingFieldOverrides,
    pairedSide?: AcceptPairedSide,
  ) {
    if (cardId === undefined) {
      return;
    }
    const own = {
      printingFields: buildPrintingFieldsFromCandidate(candidate, overrides),
      candidatePrintingIds: unlinkedGroupCandidates(detail, candidate.id).map((entry) => entry.id),
    };
    acceptPrintingGroup.mutate({
      cardId,
      sides: pairedSide === undefined ? [own] : [own, pairedSide],
    });
  }

  function linkCandidate(candidate: CandidatePrintingResponse, printingId: string) {
    linkCandidatePrintings.mutate({
      candidatePrintingIds: unlinkedGroupCandidates(detail, candidate.id).map((entry) => entry.id),
      printingId,
    });
  }

  function runStep(step: AddStep) {
    if (step.kind === "ask") {
      setPendingAdd(step.pending);
      return;
    }
    addPrinting(step.candidate, step.overrides, step.pairedSide);
  }

  function startAdd(candidate: CandidatePrintingResponse, paired?: PairedPick) {
    setPairingId(null);
    runStep(startAddStep(candidate, paired));
  }

  function confirmMissing(overrides: PrintingFieldOverrides) {
    const pending = pendingAdd;
    setPendingAdd(null);
    if (pending !== null) {
      runStep(confirmAddStep(pending, overrides));
    }
  }

  function entryBody(entry: AttentionSourceEntry) {
    const unlinked = unlinkedCandidatesForSource(detail, entry.candidateCardId);
    if (entry.groups.length === 0 && unlinked.length === 0) {
      return isSingle ? (
        <p className="text-muted-foreground px-2 py-1 text-sm">Nothing differs.</p>
      ) : null;
    }
    return (
      <>
        {entry.groups.length > 0 && (
          <AttentionChangeList
            groups={entry.groups}
            readOnly
            landscape={landscape}
            onOpenPrinting={onOpenPrinting}
          />
        )}
        {unlinked.length > 0 &&
          (renderUnlinked === undefined ? (
            <ul className="flex flex-col">
              {unlinked.map((candidate) => (
                <li key={candidate.id} className="hover:bg-muted/50 rounded-md px-2 py-1.5">
                  <div className="flex items-center gap-3">
                    {candidate.imageUrl !== null && (
                      <PrintingImageBox
                        url={candidate.imageUrl}
                        alt={candidate.shortCode}
                        landscape={landscape}
                        className={landscape ? "w-11 shrink-0" : "w-8 shrink-0"}
                        iconClassName="size-3"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{candidate.shortCode}</span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {candidateRowSummary(candidate)}
                      </span>
                    </span>
                    <Button
                      size="xs"
                      disabled={cardId === undefined || acceptPrintingGroup.isPending}
                      onClick={() => startAdd(candidate)}
                    >
                      Add printing
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={cardId === undefined || acceptPrintingGroup.isPending}
                      onClick={() => setPairingId(pairingId === candidate.id ? null : candidate.id)}
                    >
                      Add double-faced…
                    </Button>
                    <PrintingTargetMenu
                      label="Link to existing…"
                      targets={printingTargets}
                      onPick={(printingId) => linkCandidate(candidate, printingId)}
                    />
                  </div>
                  {pairingId === candidate.id && (
                    <div className="mt-2 space-y-2 pl-11">
                      <SideSearch onPick={(side) => startAdd(candidate, { faceId: side.faceId })} />
                      <p className="text-muted-foreground text-sm">
                        Or a face with no printing yet, from unlinked source rows on another card:
                      </p>
                      <CandidateSideSearch
                        language={
                          buildPrintingFieldsFromCandidate(candidate).language ??
                          WellKnown.language.EN
                        }
                        disabled={acceptPrintingGroup.isPending}
                        onPick={(pick) => startAdd(candidate, pick)}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            renderUnlinked(entry.candidateCardId)
          ))}
      </>
    );
  }

  return (
    <>
      <div className="overflow-hidden rounded-md border">
        <div className="bg-muted flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <Badge variant="warning">Unchecked</Badge>
          <span className="font-medium">
            {block.provider} (trusted) has unchecked values for this card
          </span>
          <span className="text-muted-foreground">
            {isSingle
              ? summaryText(block.changedFields, block.newPrintings)
              : `${block.entries.length} sources · ${summaryText(block.changedFields, block.newPrintings)}`}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" pending={isPending} onClick={() => void markChecked()}>
              {isSingle ? "Mark checked" : "Mark all checked"}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2 p-3">
          {block.entries.map((entry) => (
            <div key={entry.candidateCardId}>
              {!isSingle && (
                <div className="text-muted-foreground flex items-center gap-2 px-2 text-xs font-medium">
                  <span className="min-w-0 truncate">{entry.label}</span>
                  <span className="shrink-0">
                    {summaryText(entry.changedFields, entry.newPrintings)}
                  </span>
                </div>
              )}
              {entryBody(entry)}
            </div>
          ))}
        </div>
      </div>

      <MissingFieldsDialog
        open={pendingAdd !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingAdd(null);
          }
        }}
        sourceLabel={block.provider}
        title={
          pendingAdd?.stage === "paired" && pendingAdd.paired && "candidate" in pendingAdd.paired
            ? `Add the other face, ${pendingAdd.paired.candidate.shortCode}`
            : undefined
        }
        confirmLabel={
          pendingAdd?.stage === "own" && pairedSideMissing(pendingAdd.paired).length > 0
            ? "Next"
            : undefined
        }
        missing={pendingAdd?.missing ?? []}
        onConfirm={confirmMissing}
      />
    </>
  );
}

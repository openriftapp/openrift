/**
 * Every entry point here only touches `pending` rows, so a check that runs
 * twice (or crashes between check and resolve) settles the same way.
 */
import { normalizeNameForIdentity } from "@openrift/shared/card-name";
import type { CardSubmissionStatus } from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";

import type { Repos } from "../../../deps.js";
import type { Io } from "../../../io.js";
import { adoptedFields, computeProposedDiff } from "../lib/card-submission-diff.js";
import { cardSourceDifferences, linkedPrintingDifferences } from "../lib/workspace-presenters.js";
import { discardSubmissionUploads } from "./submission-uploads.js";

export function outcomeForCheckedSubmission(
  proposedDiffSize: number,
  adoptedCount: number,
  imageAttached: boolean,
): Exclude<CardSubmissionStatus, "pending"> {
  if (adoptedCount > 0 || imageAttached) {
    return "accepted";
  }
  if (proposedDiffSize === 0) {
    return "already_correct";
  }
  return "not_applied";
}

async function submittedImageAttached(repos: Repos, candidateCardId: string): Promise<boolean> {
  const candidateUrls = await repos.cardSubmissions.candidatePrintingImageUrls(candidateCardId);
  const urls = candidateUrls.filter((url) => isSubmissionUploadUrl(url));
  if (urls.length > 0) {
    const inUse = await repos.printingImages.originalUrlsInUse(urls);
    if (inUse.size > 0) {
      return true;
    }
  }
  return candidateUrls.length > urls.length
    ? repos.printingImages.linkedImageAttached(candidateCardId)
    : false;
}

/** Returns the ids of the submissions this call accepted. */
export async function resolveCheckedSubmissions(
  repos: Repos,
  args: { candidateCardIds: string[]; adminUserId: string; now: Date; io: Io },
): Promise<string[]> {
  const { candidateCardIds, adminUserId, now, io } = args;
  if (candidateCardIds.length === 0) {
    return [];
  }

  const pending = await repos.cardSubmissions.pendingByCandidateCardIds(candidateCardIds);
  if (pending.length === 0) {
    return [];
  }

  const reviewStates = await repos.candidateCards.reviewStateForCandidates(
    pending
      .map((submission) => submission.candidateCardId)
      .filter((id): id is string => id !== null),
  );

  const acceptedIds: string[] = [];
  for (const submission of pending) {
    const candidateCardId = submission.candidateCardId;
    if (candidateCardId === null) {
      continue;
    }
    const reviewState = reviewStates.get(candidateCardId);
    if (!reviewState?.checked || reviewState.uncheckedPrintings > 0) {
      continue;
    }

    const proposal = await repos.candidateCards.proposalForCandidate(candidateCardId);
    if (!proposal) {
      continue;
    }

    // A new-card submission had no card at submission time, so the stored
    // slug can't be used; look up the live card by name instead.
    const liveCard = await repos.cardSubmissions.liveCardByNormName(
      normalizeNameForIdentity(proposal.card.name),
    );
    const { snapshot } = await repos.cardSubmissions.liveSnapshot(liveCard?.id ?? null, {
      shortCodes: proposal.printings.map((printing) => printing.shortCode),
      printingIds: proposal.printings.flatMap((printing) => printing.printingId ?? []),
    });
    const currentDiff = computeProposedDiff(proposal, snapshot);
    const adopted = adoptedFields(submission.proposedDiff, currentDiff);

    const imageAttached =
      adopted.length === 0 && (await submittedImageAttached(repos, candidateCardId));
    const status = outcomeForCheckedSubmission(
      submission.proposedDiff.length,
      adopted.length,
      imageAttached,
    );

    const resolved = await repos.cardSubmissions.resolvePending(
      submission.id,
      {
        status,
        resolvedAt: now,
        resolvedByUserId: adminUserId,
        acceptedCardId: status === "accepted" ? (liveCard?.id ?? null) : null,
      },
      candidateCardId,
    );
    if (!resolved) {
      continue;
    }
    if (status === "accepted") {
      acceptedIds.push(submission.id);
    } else {
      await discardSubmissionUploads(io, repos, candidateCardId);
    }
  }

  return acceptedIds;
}

/** No-ops for candidates from scraped providers, which have no ledger row. */
export async function rejectIgnoredSubmission(
  repos: Repos,
  args: { provider: string; externalId: string; adminUserId: string; now: Date; io: Io },
): Promise<void> {
  const submission = await repos.cardSubmissions.getByExternalId(args.provider, args.externalId);
  if (!submission || submission.status === "rejected") {
    return;
  }
  await repos.cardSubmissions.resolve(
    submission.id,
    {
      status: "rejected",
      resolvedAt: args.now,
      resolvedByUserId: args.adminUserId,
    },
    args.externalId,
  );
  if (submission.candidateCardId) {
    await discardSubmissionUploads(args.io, repos, submission.candidateCardId);
  }
}

export async function reopenUnignoredSubmission(
  repos: Repos,
  args: { provider: string; externalId: string },
): Promise<void> {
  const submission = await repos.cardSubmissions.getByExternalId(args.provider, args.externalId);
  if (!submission || submission.status !== "rejected") {
    return;
  }
  await repos.cardSubmissions.reopen(submission.id);
}

/** An attached image counts as decided while it still awaits rehosting. */
async function hasUndecidedCandidateRows(
  repos: Pick<Repos, "keywords" | "workspaceQueue" | "printingImages">,
  candidateCardId: string,
): Promise<boolean> {
  const [cardRows, linkedRows, newRows, costKeywords] = await Promise.all([
    repos.workspaceQueue.uncheckedCardDifferences(candidateCardId),
    repos.workspaceQueue.uncheckedLinkedPrintings(candidateCardId),
    repos.workspaceQueue.newCandidatePrintings(candidateCardId),
    repos.keywords.listCostKeywords(),
  ]);
  if (newRows.length > 0 || cardRows.some((row) => cardSourceDifferences(row).length > 0)) {
    return true;
  }
  const differences = linkedRows.map((row) => ({
    imageUrl: row.candidate.imageUrl,
    ...linkedPrintingDifferences(row, costKeywords),
  }));
  if (differences.some((row) => row.faceFields.length > 0 || row.printingFields.length > 0)) {
    return true;
  }
  const newImages = differences.flatMap((row) =>
    row.newImage && typeof row.imageUrl === "string" ? [row.imageUrl] : [],
  );
  const attached = await repos.printingImages.originalUrlsInUse(newImages);
  return newImages.some((url) => !attached.has(url));
}

export async function settleWhenDecided(
  repos: Repos,
  io: Io,
  args: { candidateCardId: string; adminUserId: string; now: Date },
): Promise<{ submissionId: string; status: CardSubmissionStatus } | null> {
  const { candidateCardId, adminUserId, now } = args;
  const [submission] = await repos.cardSubmissions.pendingByCandidateCardIds([candidateCardId]);
  if (submission === undefined) {
    return null;
  }
  if (await hasUndecidedCandidateRows(repos, candidateCardId)) {
    return { submissionId: submission.id, status: "pending" };
  }
  const status = submission.acceptedCardId === null ? "not_applied" : "accepted";
  const settled = await repos.cardSubmissions.resolvePending(
    submission.id,
    {
      status,
      resolvedAt: now,
      resolvedByUserId: adminUserId,
      acceptedCardId: submission.acceptedCardId,
    },
    candidateCardId,
  );
  if (!settled) {
    return null;
  }
  await repos.candidateCards.checkCandidateCard(candidateCardId);
  await repos.candidateCards.checkCandidatePrintingsForCard(candidateCardId);
  if (status !== "accepted") {
    await discardSubmissionUploads(io, repos, candidateCardId);
  }
  return { submissionId: submission.id, status };
}

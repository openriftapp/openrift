import type {
  AcceptCardField,
  AcceptPrintingBody,
  AcceptPrintingField,
  AcceptPairedSide,
} from "@openrift/shared/contracts/admin/card-mutations";
import type {
  CardSubmissionReason,
  CardSubmissionStatus,
} from "@openrift/shared/contracts/card-submissions";
import { resolveFinish } from "@openrift/shared/printing-accept";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest, conflict, notFound } from "../../../errors.js";
import type { Io } from "../../../io.js";
import { assertFound } from "../../../lib/assertions.js";
import { buildSizedPrintingLinkKey } from "../../../lib/printing-link-key.js";
import { isUnchangedValue } from "../../catalog/lib/field-values.js";
import { faceForNewImage } from "../../catalog/lib/image-face.js";
import {
  describeUnknownRefs,
  knownRarity,
  loadKnownPrintingRefs,
  unknownPrintingRefs,
} from "../../catalog/lib/printing-refs.js";
import {
  cardFieldBefore,
  normalizeCardFieldValue,
  writeCardField,
} from "../../catalog/services/card-field-writes.js";
import { rehostImagesInBackground } from "../../catalog/services/images/jobs.js";
import type { NewPairedSide, NewPrinting } from "../../catalog/services/printing-admin.js";
import {
  facePrintedFieldConflict,
  insertNewPrinting,
  newPrintingConflict,
  newPrintingIdentity,
  withPrintingIdentityConflicts,
} from "../../catalog/services/printing-admin.js";
import type { PrintingFieldSource } from "../../catalog/services/printing-field-writes.js";
import {
  isUnchangedPrintingValue,
  normalizePrintingFieldValue,
  writePrintingField,
} from "../../catalog/services/printing-field-writes.js";
import { recordAdminEvent } from "../../system/services/record-admin-event.js";
import { acceptFieldsFromCandidate } from "../lib/candidate-printing-accept.js";
import { assertProvidersInScope } from "../lib/card-review-scope.js";
import type { CardSubmissionRow } from "../repositories/card-submissions.js";
import { finishPrintingAccepts } from "./accept-candidate-printings.js";
import { settleWhenDecided } from "./card-submission-outcomes.js";
import { relinkCandidatePrintings } from "./relink-candidates.js";
import { discardSubmissionUploads } from "./submission-uploads.js";

interface CardFieldPick {
  field: AcceptCardField;
  value: unknown;
}

interface PrintingFieldPick {
  printingId: string;
  faceId?: string;
  field: AcceptPrintingField;
  value: unknown;
  source: PrintingFieldSource;
}

interface NewPrintingPick {
  candidatePrintingId: string;
  printingFields: AcceptPrintingBody["printingFields"];
  pairedSide?: AcceptPairedSide;
}

interface UsableNewPrinting extends Omit<NewPrintingPick, "pairedSide"> {
  pairedSide: NewPairedSide | null;
}

type PairedRow = Awaited<ReturnType<Repos["ingest"]["pairedRows"]>>[number];

interface ImagePick {
  candidatePrintingId: string;
  printingId: string;
  faceId?: string;
}

/** The side a review pick names by face; a re-sort since the page loaded may have moved it. */
async function sideOfPick(trx: Repos, pick: { printingId: string; faceId?: string }) {
  if (pick.faceId === undefined) {
    return 1;
  }
  const side = await trx.catalogMutations.sideOfFace(pick.printingId, pick.faceId);
  assertFound(side, "That face is not on the printing");
  return side;
}

interface ReviewerArgs {
  candidateCardId: string;
  adminUserId: string;
  scope: Set<string> | null;
  now: Date;
}

export interface AcceptSubmissionArgs extends ReviewerArgs {
  cardFields: CardFieldPick[];
  printingFields: PrintingFieldPick[];
  newPrintings: NewPrintingPick[];
  images: ImagePick[];
  markApplied?: boolean;
  untilDecided?: boolean;
}

interface SkippedNewPrinting {
  candidatePrintingId: string;
  reason: string;
}

export interface AcceptSubmissionResult {
  status: CardSubmissionStatus;
  applied: number;
  createdPrintingIds: string[];
  skipped: SkippedNewPrinting[];
}

export interface RejectSubmissionArgs extends ReviewerArgs {
  reason: CardSubmissionReason;
  note: string | null;
}

export interface MoveSubmissionArgs extends ReviewerArgs {
  cardId: string;
}

export interface MoveSubmissionResult {
  cardSlug: string;
}

interface CandidateRow {
  id: string;
  provider: string;
  externalId: string;
  name: string;
  normName: string;
}

async function loadCandidate(repos: Repos, args: ReviewerArgs): Promise<CandidateRow> {
  const candidate = await repos.candidateCards.candidateCardById(args.candidateCardId);
  assertFound(candidate, "Candidate card not found");
  assertProvidersInScope([candidate.provider], args.scope);
  return candidate;
}

async function loadOpenSubmission(
  repos: Repos,
  candidateCardId: string,
): Promise<CardSubmissionRow | null> {
  const submission = await repos.cardSubmissions.getByCandidateCardId(candidateCardId);
  if (submission && submission.status !== "pending") {
    throw conflict("Submission already settled");
  }
  return submission;
}

async function loadPendingSubmission(
  repos: Repos,
  candidateCardId: string,
): Promise<CardSubmissionRow> {
  const submission = await loadOpenSubmission(repos, candidateCardId);
  assertFound(submission, "Submission not found");
  return submission;
}

async function lockPendingReview(repos: Repos, candidateCardId: string): Promise<void> {
  const submission = await repos.cardSubmissions.lockByCandidateCardId(candidateCardId);
  if (submission?.status !== "pending") {
    throw conflict("Submission changed before review. Reload it to continue.");
  }
}

async function partitionNewPrintings(
  repos: Repos,
  cardId: string | null,
  picks: readonly NewPrintingPick[],
): Promise<{ usable: UsableNewPrinting[]; skipped: SkippedNewPrinting[]; collided: boolean }> {
  if (picks.length === 0) {
    return { usable: [], skipped: [], collided: false };
  }
  const known = await loadKnownPrintingRefs(
    repos,
    picks.flatMap((pick) => pick.printingFields.distributionChannelSlugs ?? []),
  );
  const pickIds = picks.map((pick) => pick.candidatePrintingId);
  const pairedRows = await repos.ingest.pairedRows(pickIds);
  const pairedByOwn = new Map(pairedRows.map((row) => [row.pairedWith, row]));

  const usable: UsableNewPrinting[] = [];
  const skipped: SkippedNewPrinting[] = [];
  const seen = new Set<string>();
  let collided = false;
  for (const entry of picks) {
    const paired = await resolvePairedSide(
      repos,
      entry,
      pairedByOwn.get(entry.candidatePrintingId),
    );
    if ("reason" in paired) {
      skipped.push({ candidatePrintingId: entry.candidatePrintingId, reason: paired.reason });
      continue;
    }
    const pick: UsableNewPrinting = { ...entry, pairedSide: paired.side };
    const { printingFields } = pick;
    const finish = resolveFinish(printingFields.finish, printingFields.rarity);
    const unknown = unknownPrintingRefs({ ...printingFields, finish }, known);
    if (unknown.length > 0) {
      skipped.push({
        candidatePrintingId: pick.candidatePrintingId,
        reason: describeUnknownRefs(unknown),
      });
      continue;
    }
    if (cardId === null) {
      usable.push(pick);
      continue;
    }
    const identity = newPrintingIdentity(cardId, pick.printingFields);
    const key = `${buildSizedPrintingLinkKey(identity)}+${pairedSideKey(pick.pairedSide)}`;
    if (seen.has(key)) {
      skipped.push({
        candidatePrintingId: pick.candidatePrintingId,
        reason:
          "another picked printing has the same short code, finish, size, language and markers",
      });
      continue;
    }
    seen.add(key);
    // A described side has no face yet, so only the insert itself can tell whether the pair exists.
    const identityConflict =
      pick.pairedSide !== null && "cardId" in pick.pairedSide
        ? null
        : await newPrintingConflict(repos, identity, pick.pairedSide?.faceId ?? null);
    if (identityConflict) {
      collided = true;
      skipped.push({ candidatePrintingId: pick.candidatePrintingId, reason: identityConflict });
      continue;
    }
    const faceConflict = await facePrintedFieldConflict(repos, cardId, {
      ...printingFields,
      rarity: knownRarity(known, printingFields.rarity) ?? printingFields.rarity,
    });
    if (faceConflict) {
      skipped.push({ candidatePrintingId: pick.candidatePrintingId, reason: faceConflict });
      continue;
    }
    usable.push(pick);
  }
  return { usable, skipped, collided };
}

function pairedSideKey(side: NewPairedSide | null): string {
  if (side === null) {
    return "";
  }
  return "faceId" in side ? side.faceId : `${side.cardId}:${side.printingFields.shortCode}`;
}

/**
 * The side a new printing is paired with: the reviewer's own pick, the listed side the contributor
 * named, or the side they described, which needs its card in the catalog and the fields a face requires.
 */
async function resolvePairedSide(
  repos: Repos,
  pick: NewPrintingPick,
  row: PairedRow | undefined,
): Promise<{ side: NewPairedSide | null } | { reason: string }> {
  if (row === undefined) {
    return { side: null };
  }
  if (row.faceId !== null) {
    return { side: { faceId: row.faceId } };
  }
  const card = await repos.cardSubmissions.liveCardByNormName(row.normName);
  if (card === null) {
    return { reason: `the other side's card "${row.cardName}" is not in the catalog yet` };
  }
  const own = pick.printingFields;
  const accepted = acceptFieldsFromCandidate({
    ...row,
    setId: row.setId ?? own.setId ?? null,
    setName: row.setName ?? own.setName ?? null,
    rarity: row.rarity ?? own.rarity,
    finish: row.finish ?? own.finish ?? null,
    language: row.language ?? own.language ?? null,
  });
  if (accepted.missing) {
    return { reason: `the other side is missing: ${accepted.missing.join(", ")}` };
  }
  const { size: _size, distributionChannelSlugs: _channels, ...printingFields } = accepted.fields;
  return { side: { cardId: card.id, printingFields, candidatePrintingIds: [row.id] } };
}

async function attachCandidateImage(trx: Repos, args: ImagePick): Promise<string> {
  const candidatePrinting = await trx.printingImages.getCandidatePrintingById(
    args.candidatePrintingId,
  );
  assertFound(candidatePrinting, "Candidate printing not found");
  const { imageUrl } = candidatePrinting;
  if (!imageUrl) {
    throw badRequest("Candidate printing has no image URL");
  }
  const face = await faceForNewImage(
    trx,
    args.printingId,
    args.faceId === undefined
      ? { shortCode: candidatePrinting.shortCode }
      : { faceId: args.faceId },
  );
  const imageId = await trx.printingImages.insertImage(args.printingId, imageUrl, "main", face);
  assertFound(imageId, "Candidate printing image could not be attached");
  return imageId;
}

export async function acceptSubmission(
  transact: Transact,
  repos: Repos,
  io: Io,
  args: AcceptSubmissionArgs,
): Promise<AcceptSubmissionResult> {
  const { candidateCardId, adminUserId, now, cardFields, printingFields, newPrintings, images } =
    args;
  const candidate = await loadCandidate(repos, args);
  const submission = await loadPendingSubmission(repos, candidateCardId);

  const liveCard = await repos.cardSubmissions.liveCardByNormName(candidate.normName);
  const {
    usable: usableNewPrintings,
    skipped,
    collided,
  } = await partitionNewPrintings(repos, liveCard?.id ?? null, newPrintings);
  if (collided) {
    await relinkCandidatePrintings(repos);
  }
  const pickCount =
    cardFields.length + printingFields.length + usableNewPrintings.length + images.length;
  // A skip is not a decision: settling here would close the submission on nothing.
  if (pickCount === 0 && skipped.length > 0) {
    throw badRequest(
      `Nothing could be applied. ${skipped.map((entry) => entry.reason).join("; ")}`,
    );
  }
  if (!liveCard && pickCount > 0) {
    throw notFound("No live card for this submission");
  }

  const created: NewPrinting[] = [];
  const imageIds: string[] = [];

  const { applied, status } = await withPrintingIdentityConflicts(transact)(async (trx) => {
    await lockPendingReview(trx, candidateCardId);
    const inner: Transact = (fn) => fn(trx);
    let count = 0;

    if (liveCard && cardFields.length > 0) {
      const before = await trx.catalogMutations.getFullCardById(liveCard.id);
      for (const pick of cardFields) {
        const value = normalizeCardFieldValue(pick.field, pick.value);
        const valueBefore = await cardFieldBefore(
          trx.catalogMutations,
          liveCard.id,
          pick.field,
          before,
        );
        if (isUnchangedValue(valueBefore, value, pick.field)) {
          continue;
        }
        await writeCardField(trx.catalogMutations, {
          cardId: liveCard.id,
          field: pick.field,
          value,
          previousName: before?.name ?? null,
        });
      }
      count += cardFields.length;
    }

    const printingsBefore = new Map<string, Record<string, unknown> | undefined>();
    for (const pick of printingFields) {
      const side = await sideOfPick(trx, pick);
      const value = await normalizePrintingFieldValue(trx, {
        printingId: pick.printingId,
        field: pick.field,
        value: pick.value,
        source: pick.source,
        side,
      });
      count += 1;
      const key = `${pick.printingId}:${side}`;
      if (!printingsBefore.has(key)) {
        printingsBefore.set(
          key,
          await trx.catalogMutations.getFullPrintingById(pick.printingId, side),
        );
      }
      const printingBefore = printingsBefore.get(key);
      if (
        printingBefore !== undefined &&
        (await isUnchangedPrintingValue(trx, pick.printingId, printingBefore, pick.field, value))
      ) {
        continue;
      }
      await writePrintingField(inner, trx, {
        printingId: pick.printingId,
        field: pick.field,
        value,
        side,
      });
      if (printingBefore !== undefined) {
        printingBefore[pick.field] = pick.field === "setId" ? undefined : value;
      }
    }

    if (liveCard && usableNewPrintings.length > 0) {
      for (const pick of usableNewPrintings) {
        created.push(
          await insertNewPrinting(
            trx,
            liveCard.id,
            pick.pairedSide === null
              ? [
                  {
                    printingFields: pick.printingFields,
                    candidatePrintingIds: [pick.candidatePrintingId],
                  },
                ]
              : [
                  {
                    printingFields: pick.printingFields,
                    candidatePrintingIds: [pick.candidatePrintingId],
                  },
                  pick.pairedSide,
                ],
          ),
        );
      }
      count += usableNewPrintings.length;
    }

    for (const pick of images) {
      imageIds.push(await attachCandidateImage(trx, pick));
      count += 1;
    }

    if (args.untilDecided === true && args.markApplied !== true) {
      if (liveCard && count > 0) {
        await trx.cardSubmissions.credit(submission.id, liveCard.id);
      }
      return { applied: count, status: "pending" as CardSubmissionStatus };
    }

    await trx.candidateCards.checkCandidateCard(candidateCardId);
    // A skipped printing is still waiting on an admin list, so checking it here
    // would drop it out of the queue without anyone having decided anything.
    await trx.candidateCards.checkCandidatePrintingsForCard(
      candidateCardId,
      skipped.map((entry) => entry.candidatePrintingId),
    );
    const skippedIds = new Set(skipped.map((entry) => entry.candidatePrintingId));
    for (const part of await trx.ingest.pairedCards(candidateCardId)) {
      if (!skippedIds.has(part.pairedWith)) {
        await trx.candidateCards.checkCandidateCard(part.id);
        await trx.candidateCards.checkCandidatePrintingsForCard(part.id);
      }
    }

    const credited = count > 0 || args.markApplied === true;
    const outcome: CardSubmissionStatus = credited ? "accepted" : "not_applied";
    await trx.cardSubmissions.resolve(submission.id, {
      status: outcome,
      resolvedAt: now,
      resolvedByUserId: adminUserId,
      acceptedCardId: liveCard && credited ? liveCard.id : null,
    });

    return { applied: count, status: outcome };
  });

  await finishPrintingAccepts(repos, io, created, { catalogChanged: applied > 0 });
  rehostImagesInBackground(io, repos.printingImages, imageIds);
  const createdPrintingIds = created.map((printing) => printing.printingId);
  let settled = status;
  if (status === "pending") {
    const outcome = await settleWhenDecided(repos, io, { candidateCardId, adminUserId, now });
    settled = outcome?.status ?? status;
  } else if (status !== "accepted") {
    await discardSubmissionUploads(io, repos, candidateCardId);
  }

  await recordAdminEvent(repos, adminUserId, {
    action: "card-submission.accept",
    entityType: "card",
    entityId: liveCard?.id ?? null,
    entityLabel: candidate.name,
    cardSlug: liveCard?.slug ?? null,
    newValues: {
      candidateCardId,
      status: settled,
      applied,
      cardFields: cardFields.map((pick) => pick.field),
      printingFields: printingFields.map((pick) => `${pick.printingId}:${pick.field}`),
      createdPrintingIds,
      images: images.length,
      skipped,
    },
  });

  return { status: settled, applied, createdPrintingIds, skipped };
}

export async function rejectSubmission(
  transact: Transact,
  repos: Repos,
  io: Io,
  args: RejectSubmissionArgs,
): Promise<void> {
  const { candidateCardId, adminUserId, now, note, reason } = args;
  const candidate = await loadCandidate(repos, args);
  const submission = await loadPendingSubmission(repos, candidateCardId);

  await transact(async (trx) => {
    await lockPendingReview(trx, candidateCardId);
    await trx.cardSubmissions.setResolutionMessage(submission.id, {
      reason,
      note,
      resolvedByUserId: adminUserId,
    });
    const pairedCards = await trx.ingest.pairedCards(candidateCardId);
    await trx.ignoredCandidates.ignoreCards([
      { provider: candidate.provider, externalId: candidate.externalId },
      ...pairedCards.map((part) => ({ provider: part.provider, externalId: part.externalId })),
    ]);
    await trx.cardSubmissions.resolve(submission.id, {
      status: "rejected",
      resolvedAt: now,
      resolvedByUserId: adminUserId,
    });
  });

  await discardSubmissionUploads(io, repos, candidateCardId);

  await recordAdminEvent(repos, adminUserId, {
    action: "card-submission.reject",
    entityType: "candidate-card",
    entityId: `${candidate.provider}:${candidate.externalId}`,
    entityLabel: candidate.name,
    newValues: { candidateCardId, reason, note },
  });
}

export async function moveSubmission(
  transact: Transact,
  repos: Repos,
  args: MoveSubmissionArgs,
): Promise<MoveSubmissionResult> {
  const { candidateCardId, adminUserId, cardId } = args;
  const candidate = await loadCandidate(repos, args);
  const submission = await loadPendingSubmission(repos, candidateCardId);
  const card = await repos.catalogMutations.getFullCardById(cardId);
  assertFound(card, "Card not found");
  if (card.normName === candidate.normName) {
    throw badRequest("Submission is already on this card");
  }

  await transact(async (trx) => {
    await lockPendingReview(trx, candidateCardId);
    await trx.candidateCards.removePrintingLinkOverridesForCandidateCard(candidateCardId);
    const pairedCards = await trx.ingest.pairedCards(candidateCardId);
    const sameCardPairs = pairedCards.filter((paired) => paired.normName === candidate.normName);
    for (const id of new Set([candidateCardId, ...sameCardPairs.map((paired) => paired.id)])) {
      await trx.candidateCards.moveCandidateCardToCard(id, {
        name: card.name,
        normName: card.normName,
      });
    }
    await trx.cardSubmissions.setCard(
      submission.id,
      { name: card.name, slug: card.slug },
      adminUserId,
    );
  });

  await recordAdminEvent(repos, adminUserId, {
    action: "card-submission.move",
    entityType: "card",
    entityId: card.id,
    entityLabel: card.name,
    cardSlug: card.slug,
    newValues: { candidateCardId, from: candidate.name },
  });

  return { cardSlug: card.slug };
}

import type { IngestCard, IngestPrinting } from "@openrift/shared/contracts/admin/card-mutations";
import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type {
  CardSubmissionInput,
  CardSubmissionKind,
  SubmissionImageEdit,
} from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
/**
 * Not `ingestCandidates`: that function deletes candidate rows absent from
 * its payload, and all user submissions share `provider = "usersubmission"`,
 * so it would wipe every other user's pending submission. This inserts one
 * candidate card with a per-submission-unique `external_id` and never deletes.
 * Payload mapping and link resolution are shared with candidate-fields.ts / candidate-links.ts.
 */
import { formatCompactUtcStamp, DAY_MS } from "@openrift/shared/format-date";
import { resolveFinish } from "@openrift/shared/printing-accept";
import { setSlugFromShortCode, shortCodeFromPublicCode } from "@openrift/shared/printing-code";
import { isClockwiseConvexQuad, quadFitsImage } from "@openrift/shared/scan/unwarp";
import { WellKnown } from "@openrift/shared/well-known";
import type { Insertable } from "kysely";

import type { CandidateCardsTable } from "../../../db/tables/candidates.js";
import type { Repos, Transact } from "../../../deps.js";
import {
  buildCandidateCardFields,
  buildCandidatePrintingFields,
  candidateCardValidator,
  candidateCardValidatorInput,
  candidatePrintingValidator,
  candidatePrintingValidatorInput,
} from "../lib/candidate-fields.js";
import { computeProposedDiff } from "../lib/card-submission-diff.js";
import { submitterLimits } from "../lib/submission-limits.js";
import type { ingestRepo } from "../repositories/ingest.js";
import {
  loadCandidateLinkIndex,
  resolveCardIdByName,
  resolvePrintingLink,
} from "./candidate-links.js";

type IngestRepo = ReturnType<typeof ingestRepo>;

interface UserSubmissionPrinting extends IngestPrinting {
  printing_id: string | null;
  image_edit: SubmissionImageEdit | null;
  other_face_id: string | null;
}

export interface UserSubmissionCard extends Omit<IngestCard, "printings"> {
  printings: UserSubmissionPrinting[];
}

/**
 * Map a validated user-submission payload to the candidate `IngestCard` shape,
 * generating the server-side external_ids. The card key is
 * `<slug>--<dateStamp>--<userId>`; printing keys extend it with a per-printing
 * disambiguator, finish and language so multiple printings in one submission
 * stay distinct.
 */
export function submissionStamp(now: Date): string {
  return `${formatCompactUtcStamp(now)}-${crypto.randomUUID().slice(0, 8)}`;
}

export function buildUserSubmissionCard(
  input: CardSubmissionInput,
  userId: string,
  dateStamp: string,
): UserSubmissionCard {
  const { slug, card } = input;
  const cardExternalId = `${slug}--${dateStamp}--${userId}`;

  const printings: UserSubmissionPrinting[] = input.printings.map((printing, index) => {
    const shortCode = shortCodeFromPublicCode(printing.public_code) ?? printing.public_code;
    const finishForId = resolveFinish(printing.finish, printing.rarity) ?? WellKnown.finish.NORMAL;
    const languageForId = (printing.language ?? WellKnown.language.EN).toLowerCase();
    // Printings sharing a public code (marker variants, two-sided pairs) stay apart by printing id.
    const codeKey = printing.public_code.split("/", 1)[0] || index.toString();
    const disambiguator =
      printing.printing_id ??
      (printing.other_face_id === undefined ? codeKey : `${codeKey}+${printing.other_face_id}`);
    const externalId = `${slug}:${disambiguator}--${dateStamp}--${userId}:${finishForId}:${languageForId}`;
    return {
      short_code: shortCode,
      set_id: printing.set_id ?? null,
      set_name: printing.set_name ?? null,
      rarity: printing.rarity ?? null,
      art_variant: printing.art_variant ?? null,
      is_signed: printing.is_signed ?? false,
      is_overnumbered: printing.is_overnumbered ?? false,
      marker_slugs: printing.marker_slugs ?? [],
      distribution_channel_slugs: printing.distribution_channel_slugs ?? [],
      finish: printing.finish ?? null,
      size: printing.size ?? null,
      artist: printing.artist ?? null,
      public_code: printing.public_code,
      printed_rules_text: printing.printed_rules_text ?? null,
      printed_effect_text: printing.printed_effect_text ?? null,
      image_url: printing.image_url ?? null,
      flavor_text: printing.flavor_text ?? null,
      external_id: externalId,
      extra_data: null,
      language: printing.language ?? null,
      printed_name: printing.printed_name ?? null,
      // The contribution form doesn't ask for the printed year; only provider
      // uploads carry it.
      printed_year: null,
      released_at: null,
      release_precision: null,
      announced_at: null,
      printing_id: printing.printing_id ?? null,
      image_edit: printing.image_edit ?? null,
      other_face_id: printing.other_face_id ?? null,
    };
  });

  return {
    name: card.name,
    types: card.types ?? (card.type ? [card.type] : []),
    super_types: card.super_types ?? [],
    domains: card.domains ?? [],
    might: card.might ?? null,
    energy: card.energy ?? null,
    power: card.power ?? null,
    might_bonus: card.might_bonus ?? null,
    // The contribution form has no card-level rules/effect text (those live on
    // printings), and no card short_code.
    rules_text: null,
    effect_text: null,
    tags: card.tags ?? [],
    short_code: null,
    external_id: cardExternalId,
    extra_data: null,
    printings,
  };
}

/**
 * Inferred from the payload, not the client: card-level data present means a
 * correction; its absence means the image flow (printing ID + URL only).
 */
export function inferSubmissionKind(card: IngestCard, cardLinked: boolean): CardSubmissionKind {
  if (!cardLinked) {
    return "new_card";
  }
  const hasCardData =
    card.types.length > 0 ||
    card.super_types.length > 0 ||
    card.domains.length > 0 ||
    card.tags.length > 0 ||
    card.might !== null ||
    card.energy !== null ||
    card.power !== null ||
    card.might_bonus !== null;
  const everyPrintingCarriesAnImage =
    card.printings.length > 0 && card.printings.every((printing) => printing.image_url !== null);
  if (!hasCardData && everyPrintingCarriesAnImage) {
    return "image";
  }
  return "correction";
}

/**
 * A client-claimed printing id counts only when one of its sides belongs to the
 * resolved card; anything else (a renamed card, a forged id) falls back to the key.
 */
async function ownedClaimedPrintingIds(
  repo: Pick<IngestRepo, "printingSideCards">,
  printings: UserSubmissionPrinting[],
  liveCardId: string | null,
): Promise<Set<string>> {
  const claimedIds = printings.flatMap((printing) => printing.printing_id ?? []);
  if (liveCardId === null || claimedIds.length === 0) {
    return new Set();
  }
  const sides = await repo.printingSideCards(claimedIds);
  return new Set(sides.filter((side) => side.cardId === liveCardId).map((side) => side.printingId));
}

function editProblem(
  upload: { width: number; height: number; quad: SubmissionImageEdit["quad"]; rotation: number },
  edit: SubmissionImageEdit,
): string | null {
  if (edit.quad !== null && !quadFitsImage(edit.quad, upload.width, upload.height)) {
    return "the corners must lie inside the photo";
  }
  if (edit.quad !== null && !isClockwiseConvexQuad(edit.quad)) {
    return "the corners must outline the card";
  }
  const alreadyEdited = upload.quad !== null || upload.rotation !== 0;
  const same =
    JSON.stringify(upload.quad) === JSON.stringify(edit.quad) && upload.rotation === edit.rotation;
  if (alreadyEdited && !same) {
    return "this photo was already sent with another crop; upload it again to crop it differently";
  }
  return null;
}

/**
 * An edit is accepted only on the submitter's own upload. It is fixed once sent, so a later
 * submission of the same photo cannot change what a pending one shows.
 */
async function checkImageEdits(
  uploads: Pick<Repos["submissionUploads"], "ownedByUser">,
  userId: string,
  printings: UserSubmissionPrinting[],
): Promise<{ edits: { url: string; edit: SubmissionImageEdit }[]; errors: string[] }> {
  const edited = printings.flatMap((printing) =>
    printing.image_edit === null
      ? []
      : [{ shortCode: printing.short_code, url: printing.image_url, edit: printing.image_edit }],
  );
  if (edited.length === 0) {
    return { edits: [], errors: [] };
  }
  const urls = edited.flatMap(({ url }) => (url !== null && isSubmissionUploadUrl(url) ? url : []));
  const ownedRows = await uploads.ownedByUser(userId, urls);
  const owned = new Map(ownedRows.map((upload) => [upload.url, upload]));
  const edits: { url: string; edit: SubmissionImageEdit }[] = [];
  const errors: string[] = [];
  for (const { shortCode, url, edit } of edited) {
    const upload = url === null ? undefined : owned.get(url);
    const problem =
      upload === undefined
        ? "only your own uploaded photo can be edited"
        : editProblem(upload, edit);
    if (problem !== null || upload === undefined) {
      errors.push(`printings.${shortCode}.image_edit: ${problem}`);
    } else {
      edits.push({ url: upload.url, edit });
    }
  }
  return { edits, errors };
}

async function checkOtherSides(
  repo: Pick<IngestRepo, "facesByIds">,
  printings: UserSubmissionPrinting[],
): Promise<string[]> {
  const paired = printings.filter((printing) => printing.other_face_id !== null);
  if (paired.length === 0) {
    return [];
  }
  const faces = await repo.facesByIds([...new Set(paired.map((p) => p.other_face_id ?? ""))]);
  const faceById = new Map(faces.map((face) => [face.id, face]));
  return paired.flatMap((printing) => {
    const path = `printings.${printing.short_code}.other_face_id`;
    const face = faceById.get(printing.other_face_id ?? "");
    if (printing.printing_id !== null) {
      return [`${path}: only a new printing can name its other side`];
    }
    if (face === undefined) {
      return [`${path}: no such version`];
    }
    if (face.language !== (printing.language ?? WellKnown.language.EN)) {
      return [`${path}: both sides must be in the same language`];
    }
    const setSlug = printing.set_id ?? setSlugFromShortCode(printing.short_code);
    if (setSlug !== null && face.setSlug.toUpperCase() !== setSlug.toUpperCase()) {
      return [`${path}: both sides must be from the same set`];
    }
    if (face.shortCode.toUpperCase() === printing.short_code.toUpperCase()) {
      return [`${path}: the other side must be a different card or code`];
    }
    return [];
  });
}

export interface SubmissionReviewTarget {
  kind: CardSubmissionKind;
  cardSlug: string | null;
  printingId: string | null;
}

/**
 * Outcome of an in-app submission. Discriminated so the route can map it to a
 * typed oRPC error without this service depending on oRPC.
 */

export type UserSubmissionResult =
  | { status: "ok"; candidateCardId: string; target: SubmissionReviewTarget }
  | { status: "rate_limited"; limit: number }
  | { status: "invalid"; errors: string[] };

interface IngestUserSubmissionArgs {
  userId: string;
  submissionNote: string | null;
  card: UserSubmissionCard;
  /** "Now", passed in so the 24h window and any test are deterministic. */
  now: Date;
}

/**
 * Insert one user-submitted candidate card and its printings under the
 * `usersubmission` provider. Enforces the per-user daily cap and resolves
 * live card/printing links so corrections land in the admin Updates tab.
 */
export function ingestUserSubmission(
  transact: Transact,
  args: IngestUserSubmissionArgs,
): Promise<UserSubmissionResult> {
  const { userId, submissionNote, card, now } = args;
  const since = new Date(now.getTime() - DAY_MS);

  return transact(async (trxRepos) => {
    const repo = trxRepos.ingest;
    const submissions = trxRepos.cardSubmissions;

    // The advisory lock serializes this user's concurrent submissions: without
    // it, parallel requests all read the same COUNT under READ COMMITTED and
    // all pass the cap. It releases when the transaction ends.
    //
    // Counted on the submission ledger, not candidate_cards: the ledger is
    // append-only, so purging staging can't reset the daily allowance.
    await repo.lockCardAndMetaSubmissions(userId);
    const { count: recent } = await submissions.recentWindowByUser(userId, since);
    const { count: limit } = await submitterLimits(trxRepos, userId);
    if (recent >= limit) {
      return { status: "rate_limited", limit };
    }

    const errors: string[] = [];
    const cardValidation = candidateCardValidator.safeParse(candidateCardValidatorInput(card));
    if (!cardValidation.success) {
      errors.push(
        ...cardValidation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
      );
    }
    for (const printing of card.printings) {
      const printingValidation = candidatePrintingValidator.safeParse(
        candidatePrintingValidatorInput(printing),
      );
      if (!printingValidation.success) {
        errors.push(
          ...printingValidation.error.issues.map(
            (issue) => `printings.${printing.short_code}.${issue.path.join(".")}: ${issue.message}`,
          ),
        );
      }
    }
    const externalIds = card.printings.map((printing) => printing.external_id);
    if (new Set(externalIds).size !== externalIds.length) {
      errors.push("printings: two printings have the same code, finish and language");
    }
    const imageEdits = await checkImageEdits(trxRepos.submissionUploads, userId, card.printings);
    errors.push(...imageEdits.errors, ...(await checkOtherSides(repo, card.printings)));
    if (errors.length > 0) {
      return { status: "invalid", errors };
    }

    // Same link index and same gate as the batch ingest, so a submission links
    // exactly where a provider upload of the same card would.
    const linkIndex = await loadCandidateLinkIndex(repo);
    const liveCardId = resolveCardIdByName(linkIndex, card.name);
    const cardLinked = liveCardId !== null;

    const ownedClaims = await ownedClaimedPrintingIds(repo, card.printings, liveCardId);

    const candidateCardFields = buildCandidateCardFields(card);
    const cardInsert: Insertable<CandidateCardsTable> = {
      provider: USER_SUBMISSION_PROVIDER,
      ...candidateCardFields,
      submittedByUserId: userId,
      submissionNote,
    };
    const candidateCardId = await repo.insertCandidateCard(cardInsert);

    const printingEntries = card.printings.map((printing) => ({
      fields: buildCandidatePrintingFields(printing),
      otherFaceId: printing.other_face_id,
      printingId: resolvePrintingLink(linkIndex, {
        provider: USER_SUBMISSION_PROVIDER,
        externalId: printing.external_id,
        shortCode: printing.short_code,
        finish: printing.finish,
        rarity: printing.rarity,
        markerSlugs: printing.marker_slugs,
        language: printing.language,
        size: printing.size,
        cardId: liveCardId,
        otherFaceId: printing.other_face_id,
        claimedPrintingId:
          printing.printing_id !== null && ownedClaims.has(printing.printing_id)
            ? printing.printing_id
            : null,
      }),
    }));
    for (const { fields, printingId, otherFaceId } of printingEntries) {
      await repo.insertCandidatePrinting({ candidateCardId, printingId, otherFaceId, ...fields });
    }
    for (const { url, edit } of imageEdits.edits) {
      await trxRepos.submissionUploads.setEdit(url, edit);
    }

    // A submission that changes nothing against the live catalog records an empty diff and resolves as already_correct, not an accept.
    const { snapshot, cardSlug } = await submissions.liveSnapshot(liveCardId, {
      shortCodes: card.printings.map((printing) => printing.short_code),
      printingIds: printingEntries.flatMap((entry) => entry.printingId ?? []),
    });
    const proposedDiff = computeProposedDiff(
      {
        card: candidateCardFields,
        printings: printingEntries.map((entry) => ({
          ...entry.fields,
          printingId: entry.printingId,
          otherFaceId: entry.otherFaceId,
        })),
      },
      snapshot,
    );
    const kind = inferSubmissionKind(card, cardLinked);
    await submissions.insert({
      userId,
      provider: USER_SUBMISSION_PROVIDER,
      externalId: card.external_id,
      candidateCardId,
      kind,
      cardName: card.name,
      cardSlug,
      note: submissionNote,
      proposedDiff,
    });

    return {
      status: "ok",
      candidateCardId,
      target: {
        kind,
        cardSlug,
        printingId: printingEntries.length === 1 ? (printingEntries[0]?.printingId ?? null) : null,
      },
    };
  });
}

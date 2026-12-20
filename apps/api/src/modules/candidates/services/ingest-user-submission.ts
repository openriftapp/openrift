import type { IngestCard, IngestPrinting } from "@openrift/shared/contracts/admin/card-mutations";
import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type {
  CardSubmissionInput,
  CardSubmissionKind,
  SubmissionImageEdit,
  SubmissionSide,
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
import type { CardSubmissionPrintingLine } from "../../../emails/card-submission-emails.js";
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
type CatalogFace = Awaited<ReturnType<IngestRepo["facesByIds"]>>[number];
type CandidateCardInput = Omit<IngestCard, "printings">;
type SubmittedCard = CardSubmissionInput["card"];
type DescribedSide = Exclude<SubmissionSide, { face_id: string }>;
type SideFields = Omit<DescribedSide, "card">;

interface SidePrinting extends Omit<IngestPrinting, "external_id"> {
  image_edit: SubmissionImageEdit | null;
}

/** A side as sent: a face the catalog lists, or a description; `card: null` is the submission's card. */
type SentSide =
  | { face_id: string; image_url: string | null; image_edit: SubmissionImageEdit | null }
  | { card: CandidateCardInput | null; printing: SidePrinting };

interface UserSubmissionPrinting {
  printing_id: string | null;
  key: string;
  sides: SentSide[];
}

export interface UserSubmissionCard extends CandidateCardInput {
  printings: UserSubmissionPrinting[];
}

/** A side with its fields filled in, from the payload or from the catalog face it names. */
interface ResolvedSide {
  card: CandidateCardInput | null;
  printing: SidePrinting & { external_id: string };
  faceId: string | null;
}

type FilledSide = Omit<ResolvedSide, "printing"> & { printing: SidePrinting };

interface ResolvedPrinting {
  index: number;
  ownIndex: number;
  printingId: string | null;
  own: ResolvedSide;
  paired: (ResolvedSide & { card: CandidateCardInput }) | null;
}

export function submissionStamp(now: Date): string {
  return `${formatCompactUtcStamp(now)}-${crypto.randomUUID().slice(0, 8)}`;
}

function toIngestCard(card: SubmittedCard, externalId: string): CandidateCardInput {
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
    external_id: externalId,
    extra_data: null,
  };
}

function toSidePrinting(side: SideFields): SidePrinting {
  return {
    short_code: shortCodeFromPublicCode(side.public_code) ?? side.public_code,
    set_id: side.set_id ?? null,
    set_name: side.set_name ?? null,
    rarity: side.rarity ?? null,
    art_variant: side.art_variant ?? null,
    is_signed: side.is_signed ?? false,
    is_overnumbered: side.is_overnumbered ?? false,
    marker_slugs: side.marker_slugs ?? [],
    distribution_channel_slugs: side.distribution_channel_slugs ?? [],
    finish: side.finish ?? null,
    size: side.size ?? null,
    artist: side.artist ?? null,
    public_code: side.public_code,
    printed_rules_text: side.printed_rules_text ?? null,
    printed_effect_text: side.printed_effect_text ?? null,
    image_url: side.image_url ?? null,
    flavor_text: side.flavor_text ?? null,
    extra_data: null,
    language: side.language ?? null,
    printed_name: side.printed_name ?? null,
    printed_year: side.printed_year ?? null,
    released_at: null,
    release_precision: null,
    announced_at: null,
    image_edit: side.image_edit ?? null,
  };
}

function toSentSide(side: SubmissionSide, cardExternalId: string): SentSide {
  if ("face_id" in side) {
    return {
      face_id: side.face_id,
      image_url: side.image_url ?? null,
      image_edit: side.image_edit ?? null,
    };
  }
  const { card, ...fields } = side;
  return {
    card: card === undefined ? null : toIngestCard(card, cardExternalId),
    printing: toSidePrinting(fields),
  };
}

function finishAndLanguageKey(printing: Pick<SidePrinting, "finish" | "rarity" | "language">) {
  const finish = resolveFinish(printing.finish, printing.rarity) ?? WellKnown.finish.NORMAL;
  const language = (printing.language ?? WellKnown.language.EN).toLowerCase();
  return `${finish}:${language}`;
}

/**
 * The card key is `<slug>--<dateStamp>--<userId>`; each printing's rows extend a per-printing key
 * with finish and language, so several printings in one submission stay distinct.
 */
export function buildUserSubmissionCard(
  input: CardSubmissionInput,
  userId: string,
  dateStamp: string,
): UserSubmissionCard {
  const { slug, card } = input;
  const printings = input.printings.map((printing, index): UserSubmissionPrinting => {
    // Printings sharing a code (marker variants, two-sided pairs) stay apart by printing id or sides.
    const sideKeys = printing.sides.map((side) =>
      "face_id" in side ? side.face_id : side.public_code.split("/", 1)[0] || index.toString(),
    );
    const key = `${slug}:${printing.printing_id ?? sideKeys.join("+")}--${dateStamp}--${userId}`;
    return {
      printing_id: printing.printing_id ?? null,
      key,
      sides: printing.sides.map((side, sideIndex) =>
        toSentSide(side, `${key}:card-${sideIndex.toString()}`),
      ),
    };
  });
  return { ...toIngestCard(card, `${slug}--${dateStamp}--${userId}`), printings };
}

function sideImage(side: SentSide): string | null {
  return "face_id" in side ? side.image_url : side.printing.image_url;
}

/**
 * Inferred from the payload: card-level data, or a photo of a version not picked from the catalog,
 * makes a correction; only listed versions with a photo each make an image submission.
 */
export function inferSubmissionKind(
  card: UserSubmissionCard,
  cardLinked: boolean,
): CardSubmissionKind {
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
    card.printings.length > 0 &&
    card.printings.every(
      (printing) =>
        printing.printing_id !== null &&
        printing.sides.length === 1 &&
        printing.sides.every((side) => sideImage(side) !== null),
    );
  if (!hasCardData && everyPrintingCarriesAnImage) {
    return "image";
  }
  return "correction";
}

function faceSide(
  side: Extract<SentSide, { face_id: string }>,
  face: CatalogFace,
  ownCardId: string | null,
): FilledSide {
  return {
    card: face.cardId === ownCardId ? null : toIngestCard({ name: face.cardName }, ""),
    faceId: face.id,
    printing: {
      ...toSidePrinting({
        public_code: face.publicCode,
        set_id: face.setSlug,
        set_name: face.setName,
        rarity: face.rarity,
        art_variant: face.artVariant,
        is_signed: face.isSigned,
        is_overnumbered: face.isOvernumbered,
        marker_slugs: face.markerSlugs,
        finish: face.finish,
        artist: face.artist,
        language: face.language,
        printed_name: face.printedName,
        printed_rules_text: face.printedRulesText,
        printed_effect_text: face.printedEffectText,
        flavor_text: face.flavorText,
        printed_year: face.printedYear,
        size: face.size,
        image_url: side.image_url,
      }),
      image_edit: side.image_edit,
    },
  };
}

/**
 * Fills in each side and picks the submission's own: the first side on the submission's card. The
 * other side keeps its card, or gets one named after the submission's card when both sides share it.
 */
function resolvePrinting(
  index: number,
  printing: UserSubmissionPrinting,
  card: UserSubmissionCard,
  faceById: Map<string, CatalogFace>,
  ownCardId: string | null,
): ResolvedPrinting | { error: string } {
  const filled: FilledSide[] = [];
  for (const side of printing.sides) {
    if ("face_id" in side) {
      const face = faceById.get(side.face_id);
      if (face === undefined) {
        return { error: "no such version" };
      }
      filled.push(faceSide(side, face, ownCardId));
    } else {
      const ownCard = side.card === null || side.card.name === card.name;
      filled.push({ card: ownCard ? null : side.card, faceId: null, printing: side.printing });
    }
  }
  const ownIndex = filled.findIndex((side) => side.card === null);
  const own = filled[ownIndex];
  if (own === undefined) {
    return { error: "no side is the card this submission is about" };
  }
  const ownSide: ResolvedSide = {
    ...own,
    printing: {
      ...own.printing,
      external_id: `${printing.key}:${finishAndLanguageKey(own.printing)}`,
    },
  };
  const other = filled.find((_side, sideIndex) => sideIndex !== ownIndex);
  if (other === undefined) {
    return { index, ownIndex, printingId: printing.printing_id, own: ownSide, paired: null };
  }
  const pairedCard = other.card ?? toIngestCard({ name: card.name }, "");
  return {
    index,
    ownIndex,
    printingId: printing.printing_id,
    own: ownSide,
    paired: {
      card: { ...pairedCard, external_id: `${ownSide.printing.external_id}:pair` },
      faceId: other.faceId,
      printing: {
        ...other.printing,
        external_id: `${ownSide.printing.external_id}:pair:${finishAndLanguageKey(other.printing)}`,
      },
    },
  };
}

/**
 * A client-claimed printing id counts only when one of its sides belongs to the
 * resolved card; anything else (a renamed card, a forged id) falls back to the key.
 */
async function ownedClaimedPrintingIds(
  repo: Pick<IngestRepo, "printingSideCards">,
  printings: ResolvedPrinting[],
  liveCardId: string | null,
): Promise<Set<string>> {
  const claimedIds = printings.flatMap((printing) => printing.printingId ?? []);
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

function printingPath(printing: ResolvedPrinting): string {
  return `printings.${printing.index.toString()}`;
}

/**
 * An edit is accepted only on the submitter's own upload. It is fixed once sent, so a later
 * submission of the same photo cannot change what a pending one shows.
 */
async function checkImageEdits(
  uploads: Pick<Repos["submissionUploads"], "ownedByUser">,
  userId: string,
  printings: ResolvedPrinting[],
): Promise<{ edits: { url: string; edit: SubmissionImageEdit }[]; errors: string[] }> {
  const edited = printings.flatMap((printing) =>
    [printing.own, printing.paired].flatMap((side, slot) =>
      side?.printing.image_edit
        ? [
            {
              path: `${printingPath(printing)}.sides.${(slot === 0 ? printing.ownIndex : 1 - printing.ownIndex).toString()}.image_edit`,
              url: side.printing.image_url,
              edit: side.printing.image_edit,
            },
          ]
        : [],
    ),
  );
  if (edited.length === 0) {
    return { edits: [], errors: [] };
  }
  const urls = edited.flatMap(({ url }) => (url !== null && isSubmissionUploadUrl(url) ? url : []));
  const ownedRows = await uploads.ownedByUser(userId, urls);
  const owned = new Map(ownedRows.map((upload) => [upload.url, upload]));
  const edits: { url: string; edit: SubmissionImageEdit }[] = [];
  const errors: string[] = [];
  for (const { path, url, edit } of edited) {
    const upload = url === null ? undefined : owned.get(url);
    const problem =
      upload === undefined
        ? "only your own uploaded photo can be edited"
        : editProblem(upload, edit);
    if (problem !== null || upload === undefined) {
      errors.push(`${path}: ${problem}`);
    } else {
      edits.push({ url: upload.url, edit });
    }
  }
  return { edits, errors };
}

function sideSetSlug(printing: Pick<IngestPrinting, "set_id" | "short_code">): string | null {
  return printing.set_id ?? setSlugFromShortCode(printing.short_code);
}

/** Both sides of one printing share language and set and differ in code. */
function pairProblem(own: SidePrinting, paired: SidePrinting): string | null {
  const language = (side: SidePrinting) => (side.language ?? WellKnown.language.EN).toUpperCase();
  if (language(own) !== language(paired)) {
    return "both sides must be in the same language";
  }
  const ownSet = sideSetSlug(own);
  const pairedSet = sideSetSlug(paired);
  if (ownSet !== null && pairedSet !== null && ownSet.toUpperCase() !== pairedSet.toUpperCase()) {
    return "both sides must be from the same set";
  }
  if (own.short_code.toUpperCase() === paired.short_code.toUpperCase()) {
    return "the two sides must be different cards or codes";
  }
  return null;
}

function validationErrors(path: string, side: ResolvedSide, withCard: boolean): string[] {
  const cardIssues =
    withCard && side.card !== null
      ? (candidateCardValidator.safeParse(
          candidateCardValidatorInput({ ...side.card, printings: [] }),
        ).error?.issues ?? [])
      : [];
  const printingIssues =
    candidatePrintingValidator.safeParse(candidatePrintingValidatorInput(side.printing)).error
      ?.issues ?? [];
  return [
    ...cardIssues.map((issue) => `${path}.card.${issue.path.join(".")}: ${issue.message}`),
    ...printingIssues.map((issue) => `${path}.${issue.path.join(".")}: ${issue.message}`),
  ];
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
  | {
      status: "ok";
      candidateCardId: string;
      target: SubmissionReviewTarget;
      printings: CardSubmissionPrintingLine[];
    }
  | { status: "rate_limited"; limit: number }
  | { status: "invalid"; errors: string[] };

interface IngestUserSubmissionArgs {
  userId: string;
  submissionNote: string | null;
  card: UserSubmissionCard;
  /** "Now", passed in so the 24h window and any test are deterministic. */
  now: Date;
  /** Existing ledger row, locked by the contributor edit transaction. */
  replace?: { id: string; stagingIds: string[] };
}

/**
 * Inserts a submission under the `usersubmission` provider, within the daily cap. A paired
 * side gets a candidate card of its own that is no submission; both rows share a `pair_id`.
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
    if (!args.replace) {
      await repo.lockCardAndMetaSubmissions(userId);
      const { count: recent } = await submissions.recentWindowByUser(userId, since);
      const { count: limit } = await submitterLimits(trxRepos, userId);
      if (recent >= limit) {
        return { status: "rate_limited", limit };
      }
    }

    // Same link index and same gate as the batch ingest, so a submission links
    // exactly where a provider upload of the same card would.
    const linkIndex = await loadCandidateLinkIndex(repo);
    const liveCardId = resolveCardIdByName(linkIndex, card.name);
    const cardLinked = liveCardId !== null;

    const faceIds = card.printings.flatMap((printing) =>
      printing.sides.flatMap((side) => ("face_id" in side ? [side.face_id] : [])),
    );
    const faces = faceIds.length === 0 ? [] : await repo.facesByIds([...new Set(faceIds)]);
    const faceById = new Map(faces.map((face) => [face.id, face]));

    const errors: string[] = [];
    const cardValidation = candidateCardValidator.safeParse(
      candidateCardValidatorInput({ ...card, printings: [] }),
    );
    if (!cardValidation.success) {
      errors.push(
        ...cardValidation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
      );
    }
    const printings: ResolvedPrinting[] = [];
    for (const [index, sent] of card.printings.entries()) {
      const resolved = resolvePrinting(index, sent, card, faceById, liveCardId);
      if ("error" in resolved) {
        errors.push(`printings.${index.toString()}: ${resolved.error}`);
        continue;
      }
      printings.push(resolved);
      const path = printingPath(resolved);
      errors.push(...validationErrors(path, resolved.own, false));
      if (resolved.paired !== null) {
        errors.push(...validationErrors(`${path}.paired`, resolved.paired, true));
        if (resolved.printingId !== null) {
          errors.push(`${path}: only a new printing can have two sides`);
        }
        const problem = pairProblem(resolved.own.printing, resolved.paired.printing);
        if (problem !== null) {
          errors.push(`${path}: ${problem}`);
        }
      }
    }
    const externalIds = printings.map((printing) => printing.own.printing.external_id);
    if (new Set(externalIds).size !== externalIds.length) {
      errors.push("printings: two printings have the same code, finish and language");
    }
    const imageEdits = await checkImageEdits(trxRepos.submissionUploads, userId, printings);
    errors.push(...imageEdits.errors);
    if (errors.length > 0) {
      return { status: "invalid", errors };
    }

    const ownedClaims = await ownedClaimedPrintingIds(repo, printings, liveCardId);

    const candidateCardFields = buildCandidateCardFields({ ...card, printings: [] });
    const cardInsert: Insertable<CandidateCardsTable> = {
      provider: USER_SUBMISSION_PROVIDER,
      ...candidateCardFields,
      submittedByUserId: userId,
      submissionNote,
    };
    const candidateCardId = await repo.insertCandidateCard(cardInsert);

    const entries = printings.map((printing) => {
      const own = printing.own.printing;
      const paired = printing.paired;
      return {
        printing,
        fields: buildCandidatePrintingFields(own),
        // A side paired with a side the catalog lacks is a new printing, whatever matches it.
        printingId:
          paired !== null && paired.faceId === null
            ? null
            : resolvePrintingLink(linkIndex, {
                provider: USER_SUBMISSION_PROVIDER,
                externalId: own.external_id,
                shortCode: own.short_code,
                finish: own.finish,
                rarity: own.rarity,
                markerSlugs: own.marker_slugs,
                language: own.language,
                size: own.size,
                cardId: liveCardId,
                pairedFaceId: paired?.faceId ?? null,
                claimedPrintingId:
                  printing.printingId !== null && ownedClaims.has(printing.printingId)
                    ? printing.printingId
                    : null,
              }),
      };
    });
    for (const entry of entries) {
      const { own, paired } = entry.printing;
      const pairId = paired === null ? null : crypto.randomUUID();
      await repo.insertCandidatePrinting({
        candidateCardId,
        printingId: entry.printingId,
        faceId: own.faceId,
        pairId,
        ...entry.fields,
      });
      if (paired === null) {
        continue;
      }
      const pairedCardId = await repo.insertCandidateCard({
        provider: USER_SUBMISSION_PROVIDER,
        ...buildCandidateCardFields({ ...paired.card, printings: [] }),
        submittedByUserId: userId,
        submissionNote: null,
      });
      await repo.insertCandidatePrinting({
        candidateCardId: pairedCardId,
        printingId: null,
        faceId: paired.faceId,
        pairId,
        ...buildCandidatePrintingFields(paired.printing),
      });
    }
    for (const { url, edit } of imageEdits.edits) {
      await trxRepos.submissionUploads.setEdit(url, edit);
    }

    // A submission that changes nothing against the live catalog records an empty diff and resolves as already_correct, not an accept.
    const { snapshot, cardSlug } = await submissions.liveSnapshot(liveCardId, {
      shortCodes: entries.map((entry) => entry.printing.own.printing.short_code),
      printingIds: entries.flatMap((entry) => entry.printingId ?? []),
    });
    const proposedDiff = computeProposedDiff(
      {
        card: candidateCardFields,
        printings: entries.map((entry) => ({
          ...entry.fields,
          printingId: entry.printingId,
          paired: entry.printing.paired !== null,
        })),
      },
      snapshot,
    );
    const kind = inferSubmissionKind(card, cardLinked);
    const values = {
      externalId: card.external_id,
      candidateCardId,
      kind,
      cardName: card.name,
      cardSlug,
      note: submissionNote,
      proposedDiff,
    };
    if (args.replace) {
      await submissions.replaceStaging(args.replace.id, values);
      await repo.deleteCandidateCards(args.replace.stagingIds);
    } else {
      await submissions.insert({ userId, provider: USER_SUBMISSION_PROVIDER, ...values });
    }

    return {
      status: "ok",
      candidateCardId,
      printings: printings.map(({ own }) => ({
        publicCode: own.printing.public_code,
        setName: own.printing.set_name,
        language: own.printing.language,
        finish: own.printing.finish,
      })),
      target: {
        kind,
        cardSlug,
        printingId: entries.length === 1 ? (entries[0]?.printingId ?? null) : null,
      },
    };
  });
}

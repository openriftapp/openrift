import { appendSetTotal, fixTypography } from "@openrift/shared/fix-typography";
import type { RequiredAcceptPrintingField } from "@openrift/shared/printing-accept";
import { REQUIRED_ACCEPT_PRINTING_FIELDS, resolveFinish } from "@openrift/shared/printing-accept";
import { trimToNull } from "@openrift/shared/strings";
import type { ArtVariant, CardSize, Finish, Rarity } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest, conflict } from "../../../errors.js";
import type { Io } from "../../../io.js";
import { assertFound } from "../../../lib/assertions.js";
import { isForeignKeyViolation, isUniqueViolationOn } from "../../../lib/pg-errors.js";
import { candidateAcceptKey } from "../../candidates/lib/candidate-printing-accept.js";
import type { candidateCardsRepo } from "../../candidates/repositories/candidate-cards.js";
import { faceForNewImage } from "../lib/image-face.js";
import {
  describeUnknownRefs,
  knownRarity,
  loadKnownPrintingRefs,
  unknownPrintingRefs,
} from "../lib/printing-refs.js";
import type {
  catalogDeleteGuardsRepo,
  PrintingDeleteBlockers,
} from "../repositories/catalog-delete-guards.js";
import type {
  catalogMutationsRepo,
  FacePrintedFields,
  PrintingIdentityKey,
} from "../repositories/catalog-mutations.js";
import type { distributionChannelsRepo } from "../repositories/distribution-channels.js";
import { deleteRehostFiles } from "./images/variants.js";

type CatalogMutationsRepo = ReturnType<typeof catalogMutationsRepo>;
type CandidateCardsRepo = ReturnType<typeof candidateCardsRepo>;
type CatalogDeleteGuardsRepo = ReturnType<typeof catalogDeleteGuardsRepo>;
type DistributionChannelsRepo = ReturnType<typeof distributionChannelsRepo>;

/**
 * Runs inside a transaction so the sync trigger's intermediate empty state
 * only has to satisfy the deferrable uniqueness checks at commit time.
 */
export async function updatePrintingMarkers(
  transact: Transact,
  printingId: string,
  newSlugs: readonly string[],
  side: 1 | 2 = 1,
): Promise<void> {
  await transact(async (trxRepos) => {
    const printing = await trxRepos.catalogMutations.getPrintingById(printingId);
    assertFound(printing, "Printing not found");

    if (newSlugs.length === 0) {
      await trxRepos.markers.setForPrinting(printingId, [], side);
      return;
    }

    const markerRows = await trxRepos.markers.listBySlugs(newSlugs);
    const known = new Set(markerRows.map((m) => m.slug));
    const missing = newSlugs.filter((s) => !known.has(s));
    if (missing.length > 0) {
      throw badRequest(`Unknown marker slug(s): ${missing.join(", ")}`);
    }

    await trxRepos.markers.setForPrinting(
      printingId,
      markerRows.map((m) => m.id),
      side,
    );
  });
}

export async function updatePrintingDistributionChannels(
  repos: {
    catalogMutations: CatalogMutationsRepo;
    distributionChannels: DistributionChannelsRepo;
  },
  printingId: string,
  newSlugs: readonly string[],
): Promise<void> {
  const printing = await repos.catalogMutations.getPrintingById(printingId);
  assertFound(printing, "Printing not found");

  if (newSlugs.length === 0) {
    await repos.distributionChannels.setForPrinting(printingId, []);
    return;
  }

  const channelRows = await repos.distributionChannels.listBySlugs(newSlugs);
  const known = new Set(channelRows.map((c) => c.slug));
  const missing = newSlugs.filter((s) => !known.has(s));
  if (missing.length > 0) {
    throw badRequest(`Unknown distribution channel slug(s): ${missing.join(", ")}`);
  }

  await repos.distributionChannels.setForPrinting(
    printingId,
    channelRows.map((c) => ({ channelId: c.id })),
  );
}

export async function deletePrintingRows(
  trxRepos: { catalogMutations: CatalogMutationsRepo; candidateCards: CandidateCardsRepo },
  printingIds: string[],
  cardId?: string,
): Promise<string[]> {
  await trxRepos.catalogMutations.detachDecksBeforeCatalogDeletion(printingIds, cardId);
  const imageFileIds: string[] = [];
  for (const printingId of printingIds) {
    await trxRepos.candidateCards.unlinkCandidatePrintingsByPrintingId(printingId);
    const images = await trxRepos.catalogMutations.deletePrintingImagesByPrintingId(printingId);
    await trxRepos.candidateCards.deletePrintingLinkOverridesById(printingId);
    const deleted = await trxRepos.catalogMutations.deletePrintingById(printingId);
    imageFileIds.push(
      ...images.map((img) => img.imageFileId),
      ...(deleted?.releasedImageFileIds ?? []),
    );
  }
  return imageFileIds;
}

/**
 * Call after the transaction that dropped the references has committed. Files
 * are removed only for rows whose delete committed.
 */
export async function cleanupOrphanedImageFiles(
  io: Io,
  transact: Transact,
  imageFileIds: readonly string[],
): Promise<void> {
  for (const imageFileId of new Set(imageFileIds)) {
    const deleted = await transact((trx) =>
      trx.catalogMutations.deleteImageFileIfUnreferenced(imageFileId),
    );
    if (deleted?.rehostedUrl) {
      await deleteRehostFiles(io, deleted.rehostedUrl);
    }
  }
}

const PRINTING_BLOCKER_LABELS: Record<keyof PrintingDeleteBlockers, string> = {
  copies: "collection copies",
  collectionEvents: "collection history entries",
  listEntries: "list entries",
  loans: "loans",
  cardTrades: "trades",
  marketplaceProductVariants: "marketplace variant mappings",
  productPrintings: "marketplace product mappings",
};

function throwIfPrintingBlocked(blockers: PrintingDeleteBlockers): void {
  const blocking = Object.entries(blockers).filter(([, count]) => count > 0);
  if (blocking.length > 0) {
    const detail = blocking
      .map(
        ([source, count]) =>
          `${PRINTING_BLOCKER_LABELS[source as keyof PrintingDeleteBlockers]} (${count})`,
      )
      .join(", ");
    throw conflict(`Printing cannot be deleted, it is still referenced by: ${detail}`);
  }
}

export async function deletePrinting(
  transact: Transact,
  io: Io,
  repos: { catalogMutations: CatalogMutationsRepo; catalogDeleteGuards: CatalogDeleteGuardsRepo },
  printingId: string,
): Promise<void> {
  const mut = repos.catalogMutations;
  const guards = repos.catalogDeleteGuards;

  const printing = await mut.getPrintingById(printingId);
  assertFound(printing, "Printing not found");

  throwIfPrintingBlocked(await guards.countForPrinting(printing.id));

  let deletedImageFileIds: string[];
  try {
    deletedImageFileIds = await transact((trxRepos) => deletePrintingRows(trxRepos, [printing.id]));
  } catch (error: unknown) {
    // 23503 foreign_key_violation: a row appeared between the blocker check
    // and the delete; re-check so the client still gets a clean CONFLICT.
    if (isForeignKeyViolation(error)) {
      throwIfPrintingBlocked(await guards.countForPrinting(printing.id));
    }
    throw error;
  }

  await cleanupOrphanedImageFiles(io, transact, deletedImageFileIds);
}

interface NewPrintingFields {
  shortCode: string;
  setId?: string;
  setName?: string | null;
  rarity: string;
  artVariant?: string;
  isSigned?: boolean;
  isOvernumbered?: boolean;
  markerSlugs?: string[];
  distributionChannelSlugs?: string[];
  finish?: string;
  size?: string;
  artist: string;
  publicCode: string;
  printedRulesText?: string | null;
  printedEffectText?: string | null;
  flavorText?: string | null;
  imageUrl?: string | null;
  language?: string;
  printedName?: string | null;
  printedYear?: number | null;
}

type NewPrintingRepos = Pick<
  Repos,
  | "catalogMutations"
  | "candidateCards"
  | "cardTokens"
  | "distributionChannels"
  | "enums"
  | "ingest"
  | "keywords"
  | "printingImages"
  | "sets"
>;

export interface NewPrinting {
  printingId: string;
  imageIds: string[];
}

export function newPrintingIdentity(
  cardId: string,
  fields: NewPrintingFields,
): PrintingIdentityKey {
  return {
    cardId,
    shortCode: fields.shortCode,
    finish: (resolveFinish(fields.finish, fields.rarity) ?? "") as Finish,
    size: (fields.size ?? WellKnown.cardSize.STANDARD) as CardSize,
    markerSlugs: [...(fields.markerSlugs ?? [])].sort(),
    language: fields.language ?? WellKnown.language.EN,
  };
}

type FaceCheckRepos = Pick<Repos, "catalogMutations" | "sets" | "keywords">;

async function printedFaceValues(
  repos: FaceCheckRepos,
  printingFields: NewPrintingFields,
  rarity: string,
  artist: string,
): Promise<Omit<FacePrintedFields, "setId"> & { setId: string }> {
  const setRow = printingFields.setId
    ? await repos.catalogMutations.getSetIdBySlug(printingFields.setId)
    : undefined;
  const setId = setRow?.id ?? "";
  const setTotalRow = setId ? await repos.sets.getPrintedTotal(setId) : null;
  const costKeywords = await repos.keywords.listCostKeywords();
  return {
    setId,
    rarity: rarity as Rarity,
    artVariant: (printingFields.artVariant ?? WellKnown.artVariant.NORMAL) as ArtVariant,
    isSigned: printingFields.isSigned ?? false,
    isOvernumbered: printingFields.isOvernumbered ?? false,
    artist,
    publicCode: appendSetTotal(printingFields.publicCode, setTotalRow?.printedTotal ?? null),
    printedRulesText: fixTypography(trimToNull(printingFields.printedRulesText), {
      costKeywords,
    }),
    printedEffectText: fixTypography(trimToNull(printingFields.printedEffectText), {
      costKeywords,
    }),
    flavorText: fixTypography(trimToNull(printingFields.flavorText), {
      italicParens: false,
      keywordGlyphs: false,
    }),
    printedName: trimToNull(printingFields.printedName),
    printedYear: printingFields.printedYear ?? null,
  };
}

// Art variant, signed and overnumbered fall back to their defaults upstream, so a
// default value is "not stated" and never conflicts; neither does a missing text.
const PRINTED_FACE_FIELD_CHECKS: {
  label: string;
  differs: (stored: FacePrintedFields, incoming: FacePrintedFields) => boolean;
}[] = [
  { label: "set", differs: (a, b) => a.setId !== b.setId },
  { label: "rarity", differs: (a, b) => a.rarity.toLowerCase() !== b.rarity.toLowerCase() },
  {
    label: "art variant",
    differs: (a, b) =>
      b.artVariant !== WellKnown.artVariant.NORMAL && a.artVariant !== b.artVariant,
  },
  { label: "signed", differs: (a, b) => b.isSigned && !a.isSigned },
  { label: "overnumbered", differs: (a, b) => b.isOvernumbered && !a.isOvernumbered },
  { label: "artist", differs: (a, b) => a.artist !== b.artist },
  { label: "public code", differs: (a, b) => a.publicCode !== b.publicCode },
  ...(
    [
      ["rules text", "printedRulesText"],
      ["effect text", "printedEffectText"],
      ["flavor text", "flavorText"],
      ["printed name", "printedName"],
      ["printed year", "printedYear"],
    ] as const
  ).map(([label, field]) => ({
    label,
    differs: (a: FacePrintedFields, b: FacePrintedFields) =>
      b[field] !== null && a[field] !== b[field],
  })),
];

function describeFaceConflict(
  stored: FacePrintedFields,
  incoming: FacePrintedFields,
  faceIdentity: Pick<PrintingIdentityKey, "shortCode" | "finish" | "language">,
): string | null {
  const trimmedStored: FacePrintedFields = {
    ...stored,
    artist: stored.artist.trim(),
    publicCode: stored.publicCode.trim(),
    printedRulesText: trimToNull(stored.printedRulesText),
    printedEffectText: trimToNull(stored.printedEffectText),
    flavorText: trimToNull(stored.flavorText),
    printedName: trimToNull(stored.printedName),
  };
  const differing = PRINTED_FACE_FIELD_CHECKS.filter((check) =>
    check.differs(trimmedStored, incoming),
  );
  if (differing.length === 0) {
    return null;
  }
  const { shortCode, finish, language } = faceIdentity;
  return `The existing ${shortCode} ${finish} ${language} face differs in ${differing.map((check) => check.label).join(", ")}. Edit that face or the source first.`;
}

function incomingFaceValues(repos: FaceCheckRepos, printingFields: NewPrintingFields) {
  return printedFaceValues(
    repos,
    printingFields,
    printingFields.rarity,
    trimToNull(printingFields.artist) ?? "",
  );
}

export async function facePrintedFieldConflict(
  repos: FaceCheckRepos,
  cardId: string,
  printingFields: NewPrintingFields,
): Promise<string | null> {
  const { size: _size, ...faceIdentity } = newPrintingIdentity(cardId, printingFields);
  const face = await repos.catalogMutations.findFaceIdByIdentity(faceIdentity);
  if (!face) {
    return null;
  }
  const stored = await repos.catalogMutations.getFacePrintedFields(face.id);
  if (!stored) {
    return null;
  }
  return describeFaceConflict(
    stored,
    await incomingFaceValues(repos, printingFields),
    faceIdentity,
  );
}

function faceIdentityKey(identity: Omit<PrintingIdentityKey, "size">): string {
  return JSON.stringify([
    identity.cardId,
    identity.shortCode,
    identity.finish,
    identity.language,
    [...identity.markerSlugs].sort(),
  ]);
}

function cachedFaceCheckRepos(repos: FaceCheckRepos): FaceCheckRepos {
  const setIds = new Map<
    string,
    ReturnType<FaceCheckRepos["catalogMutations"]["getSetIdBySlug"]>
  >();
  const totals = new Map<string, ReturnType<FaceCheckRepos["sets"]["getPrintedTotal"]>>();
  let costKeywords: ReturnType<FaceCheckRepos["keywords"]["listCostKeywords"]> | undefined;
  return {
    ...repos,
    catalogMutations: {
      ...repos.catalogMutations,
      getSetIdBySlug: (slug) => {
        const found = setIds.get(slug) ?? repos.catalogMutations.getSetIdBySlug(slug);
        setIds.set(slug, found);
        return found;
      },
    },
    sets: {
      ...repos.sets,
      getPrintedTotal: (id) => {
        const found = totals.get(id) ?? repos.sets.getPrintedTotal(id);
        totals.set(id, found);
        return found;
      },
    },
    keywords: {
      ...repos.keywords,
      listCostKeywords: () => {
        costKeywords ??= repos.keywords.listCostKeywords();
        return costKeywords;
      },
    },
  };
}

export async function facePrintedFieldConflicts(
  repos: FaceCheckRepos,
  entries: readonly { cardId: string; printingFields: NewPrintingFields }[],
): Promise<(string | null)[]> {
  const identities = entries.map(({ cardId, printingFields }) => {
    const { size: _size, ...faceIdentity } = newPrintingIdentity(cardId, printingFields);
    return faceIdentity;
  });
  const stored = await repos.catalogMutations.facePrintedFieldsByIdentities(identities);
  const storedByKey = new Map(stored.map((row) => [faceIdentityKey(row), row]));
  const cached = cachedFaceCheckRepos(repos);
  const conflicts: (string | null)[] = [];
  for (const [index, identity] of identities.entries()) {
    const face = storedByKey.get(faceIdentityKey(identity));
    const entry = entries[index];
    conflicts.push(
      face === undefined || entry === undefined
        ? null
        : describeFaceConflict(
            face,
            await incomingFaceValues(cached, entry.printingFields),
            identity,
          ),
    );
  }
  return conflicts;
}

async function otherCardOwnerConflict(
  repos: Pick<Repos, "catalogMutations">,
  identity: Omit<PrintingIdentityKey, "size">,
): Promise<string | null> {
  const { cardId, shortCode, finish, markerSlugs, language } = identity;
  const owner = await repos.catalogMutations.getPrintingCardIdByComposite(
    shortCode,
    finish,
    markerSlugs,
    language,
  );
  return owner && owner.cardId !== cardId
    ? `Printing "${shortCode}:${finish}:${language}" already belongs to a different card`
    : null;
}

export async function newPrintingConflict(
  repos: Pick<Repos, "catalogMutations">,
  identity: PrintingIdentityKey,
  pairedFaceId: string | null = null,
): Promise<string | null> {
  const ownerConflict = await otherCardOwnerConflict(repos, identity);
  if (ownerConflict) {
    return ownerConflict;
  }
  const identical = await repos.catalogMutations.findPrintingIdByIdentity(identity, pairedFaceId);
  return identical ? existingPrintingMessage(identity) : null;
}

function existingPrintingMessage(identity: PrintingIdentityKey): string {
  const { shortCode, finish, size, markerSlugs, language } = identity;
  const markerPart = markerSlugs.length > 0 ? markerSlugs.join("+") : "no markers";
  return `This card already has a printing with short code "${shortCode}" (${finish}, ${size}, ${language}, ${markerPart}). Change the short code, finish, size, language, or markers to create a separate printing (art variant, rarity and signed alone are not enough), or edit the existing printing instead.`;
}

const PRINTING_IDENTITY_CONSTRAINTS = [
  "uq_printings_identity",
  "uq_faces_identity",
  "uq_faces_variant",
] as const;

export function asPrintingIdentityConflict(
  error: unknown,
  identity?: PrintingIdentityKey,
): unknown {
  if (!PRINTING_IDENTITY_CONSTRAINTS.some((name) => isUniqueViolationOn(error, name))) {
    return error;
  }
  return conflict(
    identity
      ? existingPrintingMessage(identity)
      : "Another printing already has that code, finish, size, language and marker combination.",
  );
}

export function withPrintingIdentityConflicts(transact: Transact): Transact {
  return async <T>(fn: (repos: Repos) => Promise<T>): Promise<T> => {
    try {
      return await transact(fn);
    } catch (error) {
      throw asPrintingIdentityConflict(error);
    }
  };
}

export async function createNewPrinting(
  transact: Transact,
  cardId: string,
  sides: NewSides,
): Promise<NewPrinting> {
  const [created] = await createNewPrintings(transact, cardId, [sides]);
  if (!created) {
    throw new Error("createNewPrintings returned no printing");
  }
  return created;
}

/** All or nothing, failing with the first failing group's error. A duplicate caught only at
 *  commit cannot be pinned on one of several groups and gets the generic message. */
export async function createNewPrintings(
  transact: Transact,
  cardId: string,
  groups: readonly NewSides[],
): Promise<NewPrinting[]> {
  let current: NewPrintingFields | undefined;
  try {
    return await transact(async (trx) => {
      const created: NewPrinting[] = [];
      for (const sides of groups) {
        current = sides[0].printingFields;
        created.push(await insertNewPrinting(trx, cardId, sides));
      }
      if (groups.length > 1) {
        current = undefined;
      }
      return created;
    });
  } catch (error) {
    throw asPrintingIdentityConflict(
      error,
      current === undefined ? undefined : newPrintingIdentity(cardId, current),
    );
  }
}

async function pinEditedCandidateLinks(
  trx: Pick<Repos, "candidateCards">,
  candidatePrintingIds: readonly string[],
  printingId: string,
  created: Parameters<typeof candidateAcceptKey>[0] & { cardId: string },
): Promise<void> {
  const createdKey = candidateAcceptKey(created);
  const candidates =
    await trx.candidateCards.linkIdentitiesForCandidatePrintings(candidatePrintingIds);
  const edited = candidates
    .filter(
      (candidate) =>
        candidate.liveCardId !== created.cardId || candidateAcceptKey(candidate) !== createdKey,
    )
    .map((candidate) => candidate.id);
  if (edited.length > 0) {
    await trx.candidateCards.upsertPrintingLinkOverrides(edited, printingId);
  }
}

/** The side on the printing's own card; it carries the printing-level fields too. */
export interface NewOwnSide {
  printingFields: NewPrintingFields;
  candidatePrintingIds: readonly string[];
}

/** The side paired with it: a face the catalog lists, or a new face on any card. */
export type NewPairedSide =
  | { faceId: string }
  | { cardId: string; printingFields: NewPrintingFields; candidatePrintingIds: readonly string[] };

export type NewSides = readonly [NewOwnSide] | readonly [NewOwnSide, NewPairedSide];

interface CheckedFace {
  cardId: string;
  fields: NewPrintingFields & { setId: string };
  artist: string;
  rarity: Rarity;
  identity: PrintingIdentityKey;
  faceIdentity: Omit<PrintingIdentityKey, "size">;
}

async function checkFaceFields(
  trx: NewPrintingRepos,
  cardId: string,
  providedFields: NewPrintingFields,
): Promise<CheckedFace> {
  const fields = {
    ...providedFields,
    shortCode: providedFields.shortCode.trim(),
    publicCode: providedFields.publicCode.trim(),
  };
  const artist = trimToNull(fields.artist);
  const required: Record<RequiredAcceptPrintingField, string | null | undefined> = {
    shortCode: fields.shortCode,
    setId: fields.setId,
    rarity: fields.rarity,
    finish: resolveFinish(fields.finish, fields.rarity),
    artist,
    publicCode: fields.publicCode,
  };
  const missingFields = REQUIRED_ACCEPT_PRINTING_FIELDS.filter((field) => !required[field]);
  const { setId } = fields;
  if (missingFields.length > 0 || !setId || !artist) {
    throw badRequest(
      `A printing needs ${missingFields.join(", ")}; a missing finish is inferred from the rarity`,
    );
  }

  const known = await loadKnownPrintingRefs(trx, fields.distributionChannelSlugs ?? []);
  const unknown = unknownPrintingRefs({ ...fields, finish: required.finish }, known);
  if (unknown.length > 0) {
    throw badRequest(`Printing ${describeUnknownRefs(unknown)}`);
  }

  assertFound(await trx.catalogMutations.getCardById(cardId), "Card not found");

  const identity = newPrintingIdentity(cardId, fields);
  const { size: _size, ...faceIdentity } = identity;
  return {
    cardId,
    fields: { ...fields, setId },
    artist,
    rarity: knownRarity(known, fields.rarity) as Rarity,
    identity,
    faceIdentity,
  };
}

async function faceInsertValues(trx: NewPrintingRepos, face: CheckedFace) {
  await trx.sets.upsert(face.fields.setId, face.fields.setName ?? face.fields.setId);
  const faceConflict = await facePrintedFieldConflict(trx, face.cardId, {
    ...face.fields,
    rarity: face.rarity,
  });
  if (faceConflict) {
    throw conflict(faceConflict);
  }
  const printed = await printedFaceValues(trx, face.fields, face.rarity, face.artist);
  const { finish, language, markerSlugs } = face.faceIdentity;
  return {
    ...printed,
    rarity: face.rarity,
    cardId: face.cardId,
    shortCode: face.fields.shortCode,
    markerSlugs,
    finish,
    artist: face.artist,
    language,
  };
}

async function attachFaceImage(
  trx: NewPrintingRepos,
  printingId: string,
  face: CheckedFace,
): Promise<string | null> {
  if (!face.fields.imageUrl) {
    return null;
  }
  const row = await trx.catalogMutations.findFaceIdByIdentity(face.faceIdentity);
  assertFound(row, "Created printing face not found");
  return trx.printingImages.insertImage(
    printingId,
    face.fields.imageUrl,
    "main",
    await faceForNewImage(trx, printingId, { faceId: row.id }),
  );
}

/** A contributor's photo of a listed side, attached only when that side is the one paired. */
async function attachPairedPhotos(
  trx: NewPrintingRepos,
  printingId: string,
  pairedFaceId: string,
  candidatePrintingIds: readonly string[],
): Promise<string[]> {
  if (candidatePrintingIds.length === 0) {
    return [];
  }
  const paired = await trx.ingest.pairedRows([...candidatePrintingIds]);
  const imageIds: string[] = [];
  for (const row of paired) {
    if (row.imageUrl === null || row.faceId !== pairedFaceId) {
      continue;
    }
    const imageId = await trx.printingImages.insertImage(
      printingId,
      row.imageUrl,
      "main",
      await faceForNewImage(trx, printingId, { faceId: pairedFaceId }),
    );
    if (imageId) {
      imageIds.push(imageId);
    }
  }
  return imageIds;
}

async function linkFaceCandidates(
  trx: NewPrintingRepos,
  printing: { id: string; size: CardSize },
  face: CheckedFace,
  candidatePrintingIds: readonly string[],
): Promise<void> {
  if (candidatePrintingIds.length === 0) {
    return;
  }
  const printingId = printing.id;
  await trx.candidateCards.linkAndCheckCandidatePrintings([...candidatePrintingIds], printingId);
  const { size } = printing;
  const { shortCode, finish, markerSlugs, language } = face.identity;
  await pinEditedCandidateLinks(trx, candidatePrintingIds, printingId, {
    cardId: face.cardId,
    shortCode,
    finish,
    rarity: face.rarity,
    markerSlugs,
    language,
    size,
  });
}

export async function insertNewPrinting(
  trx: NewPrintingRepos,
  cardId: string,
  sides: NewSides,
): Promise<NewPrinting> {
  const mut = trx.catalogMutations;
  const [ownSide, pairedSide] = sides;
  const { candidatePrintingIds } = ownSide;
  const own = await checkFaceFields(trx, cardId, ownSide.printingFields);
  const newPaired =
    pairedSide !== undefined && "cardId" in pairedSide
      ? await checkFaceFields(trx, pairedSide.cardId, pairedSide.printingFields)
      : null;
  if (newPaired !== null && newPaired.faceIdentity.language !== own.faceIdentity.language) {
    throw badRequest("Both sides of a printing must be in the same language");
  }

  let pairedFaceId: string | null = null;
  if (pairedSide !== undefined && "faceId" in pairedSide) {
    const existing = await mut.findFaceById(pairedSide.faceId);
    assertFound(existing, "Paired face not found");
    if (existing.language !== own.faceIdentity.language) {
      throw badRequest("Both sides of a printing must be in the same language");
    }
    pairedFaceId = pairedSide.faceId;
  } else if (newPaired !== null) {
    const ownerConflict = await otherCardOwnerConflict(trx, newPaired.faceIdentity);
    if (ownerConflict) {
      throw conflict(ownerConflict);
    }
    pairedFaceId = await mut.findOrInsertFace(await faceInsertValues(trx, newPaired));
  }
  if (pairedFaceId !== null) {
    const ownFace = await mut.findFaceIdByIdentity(own.faceIdentity);
    if (ownFace?.id === pairedFaceId) {
      throw badRequest("The two faces must be different");
    }
  }

  const identityConflict = await newPrintingConflict(trx, own.identity, pairedFaceId);
  if (identityConflict) {
    throw conflict(identityConflict);
  }

  const channelRows = await trx.distributionChannels.listBySlugs(
    own.fields.distributionChannelSlugs ?? [],
  );
  const printingId = await mut.insertPrinting(
    { ...(await faceInsertValues(trx, own)), size: own.identity.size },
    pairedFaceId,
  );
  await trx.distributionChannels.setForPrinting(
    printingId,
    channelRows.map((c) => ({ channelId: c.id })),
  );

  await trx.keywords.recomputeForPrintingCard(printingId);
  await trx.cardTokens.recomputeForPrintingCard(printingId);

  const imageIds: string[] = [];
  for (const face of newPaired === null ? [own] : [own, newPaired]) {
    const imageId = await attachFaceImage(trx, printingId, face);
    if (imageId) {
      imageIds.push(imageId);
    }
  }

  if (pairedFaceId !== null && pairedSide !== undefined && "faceId" in pairedSide) {
    imageIds.push(
      ...(await attachPairedPhotos(trx, printingId, pairedFaceId, candidatePrintingIds)),
    );
  }

  const printing = { id: printingId, size: own.identity.size };
  await linkFaceCandidates(trx, printing, own, candidatePrintingIds);
  if (newPaired !== null && pairedSide !== undefined && "cardId" in pairedSide) {
    await linkFaceCandidates(trx, printing, newPaired, pairedSide.candidatePrintingIds);
  }

  return { printingId, imageIds };
}

import { hasFieldValue } from "@openrift/shared/catalog-field-compare";
import type {
  AcceptPairedSide,
  AcceptPrintingBody,
  AcceptPrintingGroup,
} from "@openrift/shared/contracts/admin/card-mutations";
import type {
  DeskCreateInput,
  DeskPrintingRow,
  DeskReleasePrecision,
  DeskUpdateInput,
} from "@openrift/shared/contracts/admin/printing-desk";
import {
  extractCardIdFromShortCode,
  isTbaCode,
  shortCodeFromPublicCode,
} from "@openrift/shared/printing-code";
import type {
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";

import { deskCreateFields, normalizedRelease } from "@/features/admin/lib/desk-printing-fields";
import { buildPrintingFieldsFromCandidate } from "@/features/admin/lib/printing-fields";
import type { SetReleaseYears } from "@/features/admin/lib/set-release-years";
import { setReleaseYear } from "@/features/admin/lib/set-release-years";

export interface DraftFaceFields {
  shortCode: string;
  codeTba: boolean;
  publicCode: string;
  setId: string;
  setSlug: string;
  setName: string | null;
  language: string;
  finish: string;
  rarity: string;
  artVariant: string;
  isSigned: boolean;
  isOvernumbered: boolean;
  artist: string;
  markerSlugs: string[];
  printedYear: number | null;
  printedName: string | null;
  printedRulesText: string | null;
  printedEffectText: string | null;
  flavorText: string | null;
}

export type DraftImage =
  | { kind: "file"; key: string; file: File }
  | { kind: "source"; key: string; url: string; label: string; attached: boolean };

export function isAttachedImage(image: DraftImage): boolean {
  return image.kind === "file" || image.attached;
}

interface DraftFaceCard {
  id: string;
  slug: string;
  name: string;
}

export type DraftFace =
  | {
      mode: "new";
      fields: DraftFaceFields;
      images: DraftImage[];
      card?: DraftFaceCard;
      candidatePrintingIds?: string[];
    }
  | {
      mode: "existing";
      faceId: string;
      cardName: string;
      cardSlug: string;
      cardType: string | null;
      printingId: string;
      imageUrl: string | null;
      fields: DraftFaceFields;
    };

export type ExistingDraftFace = Extract<DraftFace, { mode: "existing" }>;

export type DraftCard =
  | { mode: "existing"; id: string; slug: string; name: string; note?: string }
  | { mode: "new"; slug: string; name: string; summary: string };

export interface DraftPrintingFields {
  distributionChannelSlugs: string[];
  size: string;
  announcedAt: string | null;
  releasedAt: string | null;
  releasePrecision: DeskReleasePrecision;
  comment: string;
}

type CreationTarget = "desk" | "accept";

export interface CreationDraft {
  target: CreationTarget;
  card: DraftCard | null;
  faces: DraftFace[];
  printing: DraftPrintingFields;
  basePrintingId?: string;
  duplicateFrom?: string;
  pickRarity?: boolean;
  candidatePrintingIds: string[];
}

export interface DraftIssue {
  path: string;
  message: string;
}

export interface DuplicateProbe {
  printingId: string;
  cardId: string;
  side?: 1 | 2;
  shortCode: string;
  publicCode: string;
  language: string;
  finish: string;
  size: string;
  markerSlugs: readonly string[];
  distributionChannelSlugs: readonly string[];
  pairedFaceId: string | null;
}

export interface DuplicateCandidate {
  printingId: string;
  shortCode: string;
  publicCode: string;
  language: string;
  finish: string;
  distributionChannelSlugs: string[];
  kind: "same-language" | "other-language";
  identical: boolean;
}

export interface PlannedImageUpload {
  faceIndex: number;
  face: "front" | "back";
  mode: "main" | "additional";
  image: DraftImage;
}

export function emptyFaceFields(defaults: Partial<DraftFaceFields> = {}): DraftFaceFields {
  return {
    shortCode: "",
    codeTba: false,
    publicCode: "",
    setId: "",
    setSlug: "",
    setName: null,
    language: "",
    finish: "",
    rarity: "",
    artVariant: "",
    isSigned: false,
    isOvernumbered: false,
    artist: "",
    markerSlugs: [],
    printedYear: null,
    printedName: null,
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    ...defaults,
  };
}

function emptyPrintingFields(defaults: Partial<DraftPrintingFields> = {}): DraftPrintingFields {
  return {
    distributionChannelSlugs: [],
    size: "",
    announcedAt: null,
    releasedAt: null,
    releasePrecision: "day",
    comment: "",
    ...defaults,
  };
}

function faceFieldsFromDeskRow(row: DeskPrintingRow): DraftFaceFields {
  const codeTba = isTbaCode(row.publicCode);
  return emptyFaceFields({
    shortCode: row.shortCode,
    codeTba,
    publicCode: row.publicCode,
    setId: row.setId,
    setSlug: row.setSlug,
    setName: row.setName,
    language: row.language,
    finish: row.finish,
    rarity: row.rarity,
    artist: row.artist,
    markerSlugs: [...row.markerSlugs],
  });
}

function existingFaceFromDeskRow(row: DeskPrintingRow): ExistingDraftFace {
  return {
    mode: "existing",
    faceId: row.faceId,
    cardName: row.cardName,
    cardSlug: row.cardSlug,
    cardType: row.cardType,
    printingId: row.printingId,
    imageUrl: row.activeImageUrl,
    fields: faceFieldsFromDeskRow(row),
  };
}

export function existingFacesFromDeskRows(rows: readonly DeskPrintingRow[]): ExistingDraftFace[] {
  const faces = new Map<string, ExistingDraftFace>();
  for (const row of rows) {
    if (!faces.has(row.faceId)) {
      faces.set(row.faceId, existingFaceFromDeskRow(row));
    }
  }
  for (const row of rows) {
    const paired = row.pairedSide;
    if (paired && !faces.has(paired.faceId)) {
      const fields = emptyFaceFields({
        shortCode: paired.shortCode,
        codeTba: isTbaCode(paired.publicCode),
        publicCode: paired.publicCode,
        setId: paired.setId,
        setName: paired.setName,
        language: paired.language,
        finish: paired.finish,
        rarity: paired.rarity,
        artist: paired.artist,
        markerSlugs: [...paired.markerSlugs],
      });
      faces.set(paired.faceId, {
        mode: "existing",
        faceId: paired.faceId,
        cardName: paired.cardName,
        cardSlug: paired.cardSlug,
        cardType: null,
        printingId: row.printingId,
        imageUrl: null,
        fields,
      });
    }
  }
  return [...faces.values()];
}

export function newFaceFrom(fields: DraftFaceFields): DraftFace {
  return { mode: "new", fields: { ...fields }, images: [] };
}

export function faceImages(face: DraftFace | undefined): DraftImage[] {
  return face?.mode === "new" ? face.images : [];
}

export function matchingExistingFace(
  fields: DraftFaceFields,
  faces: readonly ExistingDraftFace[],
): ExistingDraftFace | undefined {
  if (fields.codeTba) {
    return undefined;
  }
  const shortCode = fields.shortCode.trim();
  return faces.find(
    (face) =>
      face.fields.shortCode === shortCode &&
      face.fields.finish === fields.finish &&
      face.fields.language === fields.language &&
      sameSlugSet(face.fields.markerSlugs, fields.markerSlugs),
  );
}

export function draftFromBasePrinting(
  card: { id: string; slug: string; name: string },
  base: DeskPrintingRow | undefined,
  defaults: { language: string; finish: string; size: string },
  overrides: { finish?: string } = {},
): CreationDraft {
  const fields = base
    ? {
        ...faceFieldsFromDeskRow(base),
        shortCode: "",
        codeTba: false,
        publicCode: "",
        markerSlugs: [],
      }
    : emptyFaceFields({ language: defaults.language, finish: defaults.finish });
  return {
    target: "desk",
    card: { mode: "existing", ...card },
    faces: [
      { mode: "new", fields: { ...fields, language: defaults.language, ...overrides }, images: [] },
    ],
    printing: emptyPrintingFields({ size: base?.size ?? defaults.size }),
    basePrintingId: base?.printingId,
    candidatePrintingIds: [],
  };
}

/** The desk row a duplicate starts from: the printing's first side when it lists both. */
export function duplicateSource(
  rows: readonly DeskPrintingRow[],
  printingId?: string,
): DeskPrintingRow | null {
  if (printingId === undefined) {
    return null;
  }
  const sides = rows.filter((row) => row.printingId === printingId);
  return sides.find((row) => row.side === 1) ?? sides[0] ?? null;
}

export function draftFromDeskPrinting(
  card: { id: string; slug: string; name: string },
  printing: DeskPrintingRow,
): CreationDraft {
  const faces: DraftFace[] = [existingFaceFromDeskRow(printing)];
  const paired = printing.pairedSide;
  if (paired) {
    const pairedFace = existingFacesFromDeskRows([printing]).find(
      (face) => face.faceId === paired.faceId,
    );
    if (pairedFace) {
      faces.push(pairedFace);
    }
  }
  return {
    target: "desk",
    card: { mode: "existing", ...card },
    faces,
    printing: emptyPrintingFields({
      distributionChannelSlugs: [...printing.distributionChannelSlugs],
      size: printing.size,
      announcedAt: printing.announcedAt,
      releasedAt: printing.releasedAt,
      releasePrecision: printing.releasePrecision ?? "day",
      comment: printing.comment ?? "",
    }),
    basePrintingId: printing.printingId,
    duplicateFrom: printing.printingId,
    candidatePrintingIds: [],
  };
}

function faceFieldsFromCandidate(
  candidate: CandidatePrintingResponse,
  setReleaseYears: SetReleaseYears,
): DraftFaceFields {
  const fields = buildPrintingFieldsFromCandidate(candidate);
  const printedYear =
    fields.printedYear ??
    (fields.setId === undefined
      ? undefined
      : setReleaseYear(setReleaseYears, fields.setId, fields.language));
  return emptyFaceFields({
    shortCode: fields.shortCode,
    codeTba: false,
    publicCode: fields.publicCode,
    setSlug: fields.setId ?? "",
    setName: fields.setName ?? null,
    language: fields.language ?? "",
    finish: fields.finish ?? "",
    rarity: fields.rarity ?? "",
    artVariant: fields.artVariant ?? "",
    isSigned: fields.isSigned ?? false,
    isOvernumbered: fields.isOvernumbered ?? false,
    artist: fields.artist,
    markerSlugs: [...(fields.markerSlugs ?? [])],
    printedYear: printedYear ?? null,
    printedName: fields.printedName ?? null,
    printedRulesText: fields.printedRulesText ?? null,
    printedEffectText: fields.printedEffectText ?? null,
    flavorText: fields.flavorText ?? null,
  });
}

type CandidatePairedSide = NonNullable<CandidatePrintingResponse["pairedSide"]>;

function describedSideFace(
  paired: CandidatePairedSide,
  own: CandidatePrintingResponse,
  sourceLabel: string,
): DraftFace {
  const publicCode = paired.publicCode ?? "";
  const card =
    paired.cardId && paired.cardSlug
      ? { id: paired.cardId, slug: paired.cardSlug, name: paired.cardName ?? "" }
      : undefined;
  return {
    mode: "new",
    ...(card === undefined ? {} : { card }),
    candidatePrintingIds: [paired.candidatePrintingId],
    fields: emptyFaceFields({
      shortCode: shortCodeFromPublicCode(publicCode) ?? publicCode,
      publicCode,
      setSlug: own.setId ?? "",
      setName: own.setName,
      language: own.language ?? "",
      finish: own.finish ?? "",
      rarity: paired.rarity ?? own.rarity ?? "",
      artVariant: paired.artVariant ?? "",
      isSigned: paired.isSigned ?? false,
      isOvernumbered: paired.isOvernumbered ?? false,
      artist: paired.artist ?? "",
      markerSlugs: [...paired.markerSlugs],
      printedYear: paired.printedYear,
      printedName: paired.printedName,
      printedRulesText: paired.printedRulesText,
      printedEffectText: paired.printedEffectText,
      flavorText: paired.flavorText,
    }),
    images: paired.imageUrl
      ? [
          {
            kind: "source",
            key: `source:${paired.candidatePrintingId}`,
            url: paired.imageUrl,
            label: `${sourceLabel} scan`,
            attached: true,
          },
        ]
      : [],
  };
}

function listedSideFace(
  paired: CandidatePairedSide,
  faceId: string,
  language: string,
): ExistingDraftFace {
  const publicCode = paired.publicCode ?? "";
  return {
    mode: "existing",
    faceId,
    cardName: paired.cardName ?? "",
    cardSlug: paired.cardSlug ?? "",
    cardType: null,
    printingId: "",
    imageUrl: null,
    fields: emptyFaceFields({
      shortCode: shortCodeFromPublicCode(publicCode) ?? publicCode,
      publicCode,
      language,
    }),
  };
}

export function draftFromCandidatePrinting(
  card: DraftCard,
  candidate: CandidatePrintingResponse,
  sourceLabel: string,
  setReleaseYears: SetReleaseYears,
  isFavoriteSource: boolean,
): CreationDraft {
  const images: DraftImage[] = hasFieldValue(candidate.imageUrl)
    ? [
        {
          kind: "source",
          key: `source:${candidate.id}`,
          url: candidate.imageUrl as string,
          label: `${sourceLabel} scan`,
          attached: isFavoriteSource,
        },
      ]
    : [];
  const faces: DraftFace[] = [
    { mode: "new", fields: faceFieldsFromCandidate(candidate, setReleaseYears), images },
  ];
  const paired = candidate.pairedSide;
  if (paired !== null) {
    faces.push(
      paired.faceId === null
        ? describedSideFace(paired, candidate, sourceLabel)
        : listedSideFace(paired, paired.faceId, candidate.language ?? ""),
    );
  }
  return {
    target: "accept",
    card,
    faces,
    printing: emptyPrintingFields({
      distributionChannelSlugs: [...candidate.distributionChannelSlugs],
      size: candidate.size ?? "",
    }),
    candidatePrintingIds: [candidate.id],
  };
}

function picksRarity(draft: CreationDraft): boolean {
  return draft.target === "accept" || draft.pickRarity === true;
}

export function picksFaceRarity(draft: CreationDraft, index: number): boolean {
  return index > 0 || picksRarity(draft);
}

function faceIssues(face: DraftFace, index: number, draft: CreationDraft): DraftIssue[] {
  const path = `faces.${index}`;
  if (face.mode === "existing") {
    if (index === 0 && draft.card?.mode === "existing" && face.cardSlug !== draft.card.slug) {
      return [{ path, message: "The first face must belong to this card." }];
    }
    return [];
  }
  const { fields } = face;
  const back = index > 0;
  const issues: DraftIssue[] = [];
  const setKnown =
    draft.target === "desk" && !back ? fields.setId.length > 0 : fields.setSlug.length > 0;
  if (!setKnown) {
    issues.push({
      path: `${path}.set`,
      message: back ? "Pick the back face's set." : "Pick a set.",
    });
  }
  if ((back || !fields.codeTba) && fields.shortCode.trim().length === 0) {
    issues.push({
      path: `${path}.shortCode`,
      message: back ? "Enter the back face's card code." : "Enter the card code.",
    });
  }
  if (!back && fields.language.length === 0) {
    issues.push({ path: `${path}.language`, message: "Pick a language." });
  }
  if (fields.finish.length === 0) {
    issues.push({
      path: `${path}.finish`,
      message: back ? "Pick the back face's finish." : "Pick a finish.",
    });
  }
  if (picksFaceRarity(draft, index) && fields.rarity.length === 0) {
    issues.push({
      path: `${path}.rarity`,
      message: back ? "Pick the back face's rarity." : "Pick a rarity.",
    });
  }
  const artistOptional = !back && draft.target === "desk" && draft.basePrintingId !== undefined;
  if (!artistOptional && fields.artist.trim().length === 0) {
    issues.push({
      path: `${path}.artist`,
      message: back ? "Enter the back face's artist." : "Enter the artist.",
    });
  }
  if (
    !back &&
    draft.target === "accept" &&
    fields.publicCode.trim().length === 0 &&
    !fields.codeTba
  ) {
    issues.push({ path: `${path}.publicCode`, message: "Enter the public code." });
  }
  return issues;
}

export function validateDraft(draft: CreationDraft): DraftIssue[] {
  const issues: DraftIssue[] = [];
  if (draft.card === null) {
    issues.push({ path: "card", message: "Pick the card." });
  } else if (draft.target === "desk" && draft.card.mode !== "existing") {
    issues.push({ path: "card", message: "The printing desk adds printings to existing cards." });
  }
  if (draft.faces.length === 0) {
    issues.push({ path: "faces", message: "Add a face." });
  }
  if (draft.faces.length > 2) {
    issues.push({ path: "faces", message: "A printing has at most two faces." });
  }
  const [first, paired] = draft.faces;
  if (first?.mode === "existing" && paired?.mode === "existing" && first.faceId === paired.faceId) {
    issues.push({ path: "faces.1", message: "The two faces must be different." });
  }
  if (
    paired?.mode === "existing" &&
    paired.fields.language !== "" &&
    first !== undefined &&
    paired.fields.language !== first.fields.language
  ) {
    issues.push({ path: "faces.1", message: "Pick a back face in the front face's language." });
  }
  for (const [index, face] of draft.faces.entries()) {
    issues.push(...faceIssues(face, index, draft));
  }
  if (draft.printing.size.length === 0) {
    issues.push({ path: "printing.size", message: "Pick a size." });
  }
  return issues;
}

function codeStem(shortCode: string): string {
  return extractCardIdFromShortCode(shortCode.split("/")[0]?.trim() ?? "").toUpperCase();
}

function sameSlugSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const sortedB = b.toSorted();
  return a.toSorted().every((slug, index) => slug === sortedB[index]);
}

export function duplicateProbeFromDeskRow(row: DeskPrintingRow): DuplicateProbe {
  return {
    printingId: row.printingId,
    cardId: row.cardId,
    side: row.side,
    shortCode: row.shortCode,
    publicCode: row.publicCode,
    language: row.language,
    finish: row.finish,
    size: row.size,
    markerSlugs: row.markerSlugs,
    distributionChannelSlugs: row.distributionChannelSlugs,
    pairedFaceId: row.pairedSide?.faceId ?? null,
  };
}

export function duplicateProbeFromAdminPrinting(printing: AdminPrintingResponse): DuplicateProbe {
  return {
    printingId: printing.id,
    cardId: printing.cardId,
    side: printing.side === 2 ? 2 : 1,
    shortCode: printing.shortCode,
    publicCode: printing.publicCode,
    language: printing.language,
    finish: printing.finish,
    size: printing.size,
    markerSlugs: printing.markerSlugs,
    distributionChannelSlugs: printing.distributionChannelSlugs,
    pairedFaceId: printing.pairedFace?.faceId ?? null,
  };
}

function sameBack(
  draft: CreationDraft,
  probe: DuplicateProbe,
  knownFaces: readonly ExistingDraftFace[],
): boolean {
  const back = draft.faces.at(1);
  if (back === undefined) {
    return probe.pairedFaceId === null;
  }
  const faceId =
    back.mode === "existing"
      ? back.faceId
      : matchingExistingFace(
          { ...back.fields, language: draft.faces.at(0)?.fields.language ?? "" },
          knownFaces.filter((face) => face.cardSlug === (back.card?.slug ?? face.cardSlug)),
        )?.faceId;
  return faceId !== undefined && faceId === probe.pairedFaceId;
}

/**
 * Same card, code stem and channels, or the same identity and back the server rejects as a
 * conflict whatever the channels. A different language is listed apart: it is a separate printing.
 * A new back face counts as the face in `knownFaces` the server would reuse.
 */
export function findDuplicateCandidates(
  draft: CreationDraft,
  existingPrintings: readonly DuplicateProbe[],
  knownFaces: readonly ExistingDraftFace[] = [],
): DuplicateCandidate[] {
  const face = draft.faces.at(0);
  if (!face || face.fields.codeTba || draft.card?.mode !== "existing") {
    return [];
  }
  const cardId = draft.card.id;
  const stem = codeStem(face.fields.shortCode);
  if (stem.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const hits: DuplicateCandidate[] = [];
  for (const probe of existingPrintings) {
    if (
      seen.has(probe.printingId) ||
      probe.side === 2 ||
      probe.cardId !== cardId ||
      codeStem(probe.shortCode) !== stem
    ) {
      continue;
    }
    const sameLanguage = probe.language === face.fields.language;
    const identical =
      sameLanguage &&
      probe.shortCode.toUpperCase() === face.fields.shortCode.trim().toUpperCase() &&
      probe.finish === face.fields.finish &&
      probe.size === draft.printing.size &&
      sameSlugSet(probe.markerSlugs, face.fields.markerSlugs) &&
      sameBack(draft, probe, knownFaces);
    if (
      !identical &&
      !sameSlugSet(probe.distributionChannelSlugs, draft.printing.distributionChannelSlugs)
    ) {
      continue;
    }
    seen.add(probe.printingId);
    hits.push({
      printingId: probe.printingId,
      shortCode: probe.shortCode,
      publicCode: probe.publicCode,
      language: probe.language,
      finish: probe.finish,
      distributionChannelSlugs: [...probe.distributionChannelSlugs],
      kind: sameLanguage ? "same-language" : "other-language",
      identical,
    });
  }
  return hits.toSorted(
    (a, b) =>
      Number(b.kind === "same-language") - Number(a.kind === "same-language") ||
      Number(b.identical) - Number(a.identical),
  );
}

function releaseFields(printing: DraftPrintingFields) {
  return normalizedRelease(printing.releasedAt, printing.releasePrecision);
}

function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireFirstFace(draft: CreationDraft): DraftFace {
  const face = draft.faces.at(0);
  if (!face) {
    throw new Error("The draft has no face.");
  }
  return face;
}

type SidePrintingFields = Extract<AcceptPairedSide, { cardId: string }>["printingFields"];

function sidePrintingFields(fields: DraftFaceFields, language: string): SidePrintingFields {
  const shortCode = fields.shortCode.trim();
  const printingFields: SidePrintingFields = {
    shortCode,
    publicCode: fields.publicCode.trim().length > 0 ? fields.publicCode.trim() : shortCode,
    artist: fields.artist.trim(),
    rarity: fields.rarity,
    markerSlugs: [...fields.markerSlugs],
    isSigned: fields.isSigned,
    isOvernumbered: fields.isOvernumbered,
  };
  if (fields.setSlug.length > 0) {
    printingFields.setId = fields.setSlug;
  }
  if (fields.setName !== null) {
    printingFields.setName = fields.setName;
  }
  const optional = { artVariant: fields.artVariant, finish: fields.finish, language };
  for (const [key, value] of Object.entries(optional)) {
    if (value.length > 0) {
      printingFields[key as keyof typeof optional] = value;
    }
  }
  const texts = {
    printedYear: fields.printedYear,
    printedName: fields.printedName,
    printedRulesText: fields.printedRulesText,
    printedEffectText: fields.printedEffectText,
    flavorText: fields.flavorText,
  };
  for (const [key, value] of Object.entries(texts)) {
    if (value !== null) {
      Object.assign(printingFields, { [key]: value });
    }
  }
  return printingFields;
}

/** The paired side takes the own side's language: the server refuses a printing with two. */
function pairedSide(draft: CreationDraft, cardId: string): AcceptPairedSide | undefined {
  const paired = draft.faces.at(1);
  if (!paired) {
    return undefined;
  }
  if (paired.mode === "existing") {
    return { faceId: paired.faceId };
  }
  const language = requireFirstFace(draft).fields.language;
  const printingFields = sidePrintingFields(paired.fields, language);
  const sourceImage = paired.images.find((image) => image.kind === "source" && image.attached);
  if (sourceImage?.kind === "source") {
    printingFields.imageUrl = sourceImage.url;
  }
  return {
    cardId: paired.card?.id ?? cardId,
    printingFields,
    candidatePrintingIds: paired.candidatePrintingIds ?? [],
  };
}

export function toDeskCreateInput(draft: CreationDraft): DeskCreateInput {
  if (draft.card?.mode !== "existing") {
    throw new Error("The printing desk needs an existing card.");
  }
  const face = requireFirstFace(draft);
  const { fields } = face;
  const basePrintingId = face.mode === "existing" ? face.printingId : draft.basePrintingId;
  const paired = pairedSide(draft, draft.card.id);
  return {
    cardId: draft.card.id,
    ...deskCreateFields({
      ...fields,
      distributionChannelSlugs: draft.printing.distributionChannelSlugs,
      size: draft.printing.size,
      announcedAt: draft.printing.announcedAt,
      releasedAt: draft.printing.releasedAt,
      precision: draft.printing.releasePrecision,
      comment: draft.printing.comment,
    }),
    basePrintingId,
    duplicateFrom: draft.duplicateFrom,
    ...(picksRarity(draft) ? { rarity: fields.rarity } : {}),
    pairedSide:
      paired === undefined || "faceId" in paired
        ? paired
        : { cardId: paired.cardId, printingFields: paired.printingFields },
  };
}

export interface AcceptInput extends AcceptPrintingGroup {
  cardId: string;
}

export function toAcceptInput(draft: CreationDraft, cardId?: string): AcceptInput {
  const resolvedCardId = cardId ?? (draft.card?.mode === "existing" ? draft.card.id : undefined);
  if (resolvedCardId === undefined) {
    throw new Error("The accept path needs the card id.");
  }
  const face = requireFirstFace(draft);
  const sourceImage = faceImages(face).find((image) => image.kind === "source" && image.attached);
  const printingFields: AcceptPrintingBody["printingFields"] = {
    ...sidePrintingFields(face.fields, face.fields.language),
    distributionChannelSlugs: [...draft.printing.distributionChannelSlugs],
  };
  if (draft.printing.size.length > 0) {
    printingFields.size = draft.printing.size;
  }
  if (sourceImage?.kind === "source") {
    printingFields.imageUrl = sourceImage.url;
  }
  const own = { printingFields, candidatePrintingIds: [...draft.candidatePrintingIds] };
  const paired = pairedSide(draft, resolvedCardId);
  return { cardId: resolvedCardId, sides: paired === undefined ? [own] : [own, paired] };
}

/** The accept path does not write dates or the note; these go through a desk update after it. */
export function printingFollowUpFields(
  draft: CreationDraft,
): Pick<DeskUpdateInput, "announcedAt" | "releasedAt" | "releasePrecision" | "comment"> | null {
  const release = releaseFields(draft.printing);
  const comment = trimmedOrNull(draft.printing.comment);
  if (draft.printing.announcedAt === null && release.releasedAt === null && comment === null) {
    return null;
  }
  return {
    announcedAt: draft.printing.announcedAt,
    releasedAt: release.releasedAt,
    releasePrecision: release.precision as DeskReleasePrecision | null,
    comment,
  };
}

export function plannedImageUploads(draft: CreationDraft): PlannedImageUpload[] {
  return draft.faces.flatMap((face, faceIndex) => {
    const attached = faceImages(face).filter((image) => isAttachedImage(image));
    const ridesAlong =
      draft.target === "accept" && faceIndex === 0
        ? attached.find((image) => image.kind === "source")
        : undefined;
    const images = attached.filter((image) => image !== ridesAlong);
    return images.map((image, index) => ({
      faceIndex,
      face: faceIndex === 0 ? ("front" as const) : ("back" as const),
      mode: index === 0 && ridesAlong === undefined ? ("main" as const) : ("additional" as const),
      image,
    }));
  });
}

export function updateFace(draft: CreationDraft, index: number, face: DraftFace): CreationDraft {
  return { ...draft, faces: draft.faces.map((current, i) => (i === index ? face : current)) };
}

export function setBackFace(draft: CreationDraft, face: DraftFace | null): CreationDraft {
  const [first] = draft.faces;
  return { ...draft, faces: first ? (face ? [first, face] : [first]) : [] };
}

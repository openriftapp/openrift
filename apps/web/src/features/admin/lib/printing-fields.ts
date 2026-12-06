import { hasFieldValue } from "@openrift/shared/catalog-field-compare";
import type {
  AcceptPrintingBody,
  AcceptPairedSide,
} from "@openrift/shared/contracts/admin/card-mutations";
import type { RequiredAcceptPrintingField } from "@openrift/shared/printing-accept";
import { REQUIRED_ACCEPT_PRINTING_FIELDS, resolveFinish } from "@openrift/shared/printing-accept";
import { setSlugFromShortCode, shortCodeFromPublicCode } from "@openrift/shared/printing-code";
import type {
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";

type AcceptPrintingFields = AcceptPrintingBody["printingFields"];

export type RequiredPrintingField = RequiredAcceptPrintingField;

export type PrintingFieldOverrides = Partial<Record<RequiredPrintingField, string>>;

export function buildPrintingFieldsFromCandidate(
  candidate: CandidatePrintingResponse,
  overrides: Partial<Record<RequiredPrintingField, string>> = {},
): AcceptPrintingFields {
  const publicCode = overrides.publicCode ?? candidate.publicCode ?? "";
  const rarity = overrides.rarity ?? candidate.rarity;
  const fields: AcceptPrintingFields = {
    // The grids carry the public code, so the short code follows it and only
    // falls back to what the source called the printing.
    shortCode: overrides.shortCode ?? shortCodeFromPublicCode(publicCode) ?? candidate.shortCode,
    artist: overrides.artist ?? candidate.artist ?? "",
    rarity: rarity ?? "",
    publicCode,
    markerSlugs: candidate.markerSlugs,
    distributionChannelSlugs: candidate.distributionChannelSlugs,
  };

  const setId = overrides.setId ?? setSlugFromShortCode(fields.shortCode) ?? candidate.setId;
  if (hasFieldValue(setId)) {
    fields.setId = setId as string;
  }
  if (hasFieldValue(candidate.setName)) {
    fields.setName = candidate.setName;
  }
  if (hasFieldValue(candidate.artVariant)) {
    fields.artVariant = candidate.artVariant as string;
  }
  if (candidate.isSigned !== null) {
    fields.isSigned = candidate.isSigned;
  }
  if (candidate.isOvernumbered !== null) {
    fields.isOvernumbered = candidate.isOvernumbered;
  }
  const finish = overrides.finish ?? resolveFinish(candidate.finish, rarity);
  if (hasFieldValue(finish)) {
    fields.finish = finish as string;
  }
  if (hasFieldValue(candidate.size)) {
    fields.size = candidate.size as string;
  }
  if (hasFieldValue(candidate.printedRulesText)) {
    fields.printedRulesText = candidate.printedRulesText as string;
  }
  if (hasFieldValue(candidate.printedEffectText)) {
    fields.printedEffectText = candidate.printedEffectText as string;
  }
  if (hasFieldValue(candidate.flavorText)) {
    fields.flavorText = candidate.flavorText as string;
  }
  if (hasFieldValue(candidate.imageUrl)) {
    fields.imageUrl = candidate.imageUrl as string;
  }
  if (hasFieldValue(candidate.language)) {
    fields.language = candidate.language as string;
  }
  if (hasFieldValue(candidate.printedName)) {
    fields.printedName = candidate.printedName;
  }
  if (candidate.printedYear !== null) {
    fields.printedYear = candidate.printedYear;
  }

  return fields;
}

export function withExistingSideFields(
  candidate: CandidatePrintingResponse,
  printings: readonly Pick<
    AdminPrintingResponse,
    "shortCode" | "publicCode" | "language" | "finish" | "rarity" | "artist"
  >[],
): CandidatePrintingResponse {
  if (candidate.pairedSide === null) {
    return candidate;
  }
  const fields = buildPrintingFieldsFromCandidate(candidate);
  const language = fields.language ?? "EN";
  const existing = printings.find(
    (printing) =>
      printing.shortCode === fields.shortCode &&
      printing.language === language &&
      (fields.finish === undefined || printing.finish === fields.finish),
  );
  if (existing === undefined) {
    return candidate;
  }
  return {
    ...candidate,
    publicCode: existing.publicCode,
    rarity: hasFieldValue(candidate.rarity) ? candidate.rarity : existing.rarity,
    artist: hasFieldValue(candidate.artist) ? candidate.artist : existing.artist,
    finish: hasFieldValue(candidate.finish) ? candidate.finish : existing.finish,
  };
}

/** The listed face a contributor paired one of these candidates with. */
export function pairedFace(
  candidates: readonly Pick<CandidatePrintingResponse, "id" | "pairedSide">[],
  candidatePrintingIds: readonly string[],
): { faceId: string } | undefined {
  const paired = candidates.find(
    (candidate) => candidatePrintingIds.includes(candidate.id) && candidate.pairedSide !== null,
  )?.pairedSide;
  return paired?.faceId ? { faceId: paired.faceId } : undefined;
}

export interface CandidateSidePick {
  cardId: string;
  candidate: CandidatePrintingResponse;
  candidatePrintingIds: string[];
}

/** Size and distribution channels belong to the printing, so side one carries them. */
export function pairedSideFromCandidate(
  pick: CandidateSidePick,
  overrides: PrintingFieldOverrides = {},
): Extract<AcceptPairedSide, { cardId: string }> {
  const {
    size: _size,
    distributionChannelSlugs: _channels,
    ...printingFields
  } = buildPrintingFieldsFromCandidate(pick.candidate, overrides);
  return { cardId: pick.cardId, printingFields, candidatePrintingIds: pick.candidatePrintingIds };
}

export function missingPrintingFields(fields: AcceptPrintingFields): RequiredPrintingField[] {
  const record = fields as Record<string, unknown>;
  return REQUIRED_ACCEPT_PRINTING_FIELDS.filter((field) => !hasFieldValue(record[field]));
}

export function summarizeCandidatePrinting(candidate: CandidatePrintingResponse): string {
  const parts = [candidate.rarity, candidate.finish, candidate.artVariant].filter(
    (part): part is string => hasFieldValue(part),
  );
  return parts.length > 0 ? parts.join(" · ") : "No details";
}

export function candidateRowSummary(candidate: CandidatePrintingResponse): string {
  const parts = [candidate.finish, candidate.rarity, candidate.artist].filter(
    (part): part is string => hasFieldValue(part),
  );
  return parts.length > 0 ? parts.join(" · ") : "No details";
}

export function printingAsAccepted<T extends { setId: string; setSlug: string }>(printing: T): T {
  return { ...printing, setId: printing.setSlug };
}

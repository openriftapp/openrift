import {
  cardErrataFieldRules,
  cardFieldRules,
  errataAnnouncementFieldRules,
  candidateCardFieldRules,
  candidatePrintingFieldRules,
  printingFieldRules,
  setFieldRules,
} from "@openrift/shared/db-field-rules";
import { diffValueSchema, printingSideSchema } from "@openrift/shared/response-schemas";
import { parseReleaseInput } from "@openrift/shared/set-release";
import { WellKnown } from "@openrift/shared/well-known";
import { z } from "zod";

import { authedRoute } from "../_base.js";
import { dismissedValueSchema } from "./card-detail-schemas.js";

const TAG = "Admin - Cards";

const CARDS = "/api/admin/v1/cards";

const candidateCardIdParam = z.object({ candidateCardId: z.uuid() });
const cardIdParam = z.object({ cardId: z.uuid() });
const cpIdParam = z.object({ id: z.uuid() });
const printingIdParam = z.object({ printingId: z.uuid() });
const providerParam = z.object({ provider: z.string() });

const updatedCountOutput = z.object({ updated: z.number() });

const MAX_BATCH_CHECK_IDS = 1000;

export const errataAnnouncementInputSchema = z.object(errataAnnouncementFieldRules);

export type ErrataAnnouncementInput = z.infer<typeof errataAnnouncementInputSchema>;

const ERRATA_ORIGIN_MESSAGE =
  "Provide either an announcement, or a source without one (sourceUrl and effectiveDate only go with a source)";

function hasOneErrataOrigin(entry: {
  announced: boolean;
  source: string | null;
  sourceUrl: string | null;
  effectiveDate: string | null;
}): boolean {
  if (entry.announced) {
    return entry.source === null && entry.sourceUrl === null && entry.effectiveDate === null;
  }
  return entry.source !== null;
}

export const uploadErrataEntrySchema = z
  .object({
    cardSlug: cardFieldRules.slug,
    language: cardErrataFieldRules.language.optional().default(WellKnown.language.EN),
    correctedRulesText: cardErrataFieldRules.correctedRulesText.optional().default(null),
    correctedEffectText: cardErrataFieldRules.correctedEffectText.optional().default(null),
    announcement: errataAnnouncementInputSchema.nullable().optional().default(null),
    source: cardErrataFieldRules.source.optional().default(null),
    sourceUrl: cardErrataFieldRules.sourceUrl.optional().default(null),
    effectiveDate: cardErrataFieldRules.effectiveDate.optional().default(null),
  })
  .refine((entry) => entry.correctedRulesText !== null || entry.correctedEffectText !== null, {
    message: "At least one of correctedRulesText or correctedEffectText must be provided",
  })
  .refine((entry) => hasOneErrataOrigin({ ...entry, announced: entry.announcement !== null }), {
    message: ERRATA_ORIGIN_MESSAGE,
  });

export type UploadErrataEntry = z.infer<typeof uploadErrataEntrySchema>;

const entryRefSchema = z.object({
  cardSlug: z.string(),
  cardName: z.string(),
  language: z.string(),
});
export type ErrataEntryRef = z.infer<typeof entryRefSchema>;

const entryDiffSchema = z.object({
  cardSlug: z.string(),
  cardName: z.string(),
  language: z.string(),
  fields: z.array(
    z.object({ field: z.string(), from: z.string().nullable(), to: z.string().nullable() }),
  ),
});
export type ErrataEntryDiff = z.infer<typeof entryDiffSchema>;

export const uploadErrataResponseSchema = z.object({
  dryRun: z.boolean(),
  newCount: z.number(),
  updatedCount: z.number(),
  unchangedCount: z.number(),
  matchesPrintedCount: z.number(),
  errors: z.array(z.string()),
  newEntries: z.array(entryRefSchema),
  updatedEntries: z.array(entryDiffSchema),
  skippedMatchesPrinted: z.array(entryRefSchema),
  newAnnouncements: z.array(z.string()),
  changedAnnouncements: z.array(
    z.object({
      name: z.string(),
      fields: z.array(z.object({ field: z.string(), from: z.string(), to: z.string() })),
    }),
  ),
});
export type UploadErrataResponse = z.infer<typeof uploadErrataResponseSchema>;

const patchCandidatePrintingFields = {
  artVariant: candidatePrintingFieldRules.artVariant.optional(),
  isSigned: z.boolean().optional(),
  isOvernumbered: z.boolean().optional(),
  finish: candidatePrintingFieldRules.finish.optional(),
  setId: candidatePrintingFieldRules.setId.optional(),
  shortCode: candidatePrintingFieldRules.shortCode.optional(),
  rarity: candidatePrintingFieldRules.rarity.optional(),
};

export type PatchCandidatePrintingBody = z.infer<z.ZodObject<typeof patchCandidatePrintingFields>>;

// `value` stays `unknown` on the wire; the API validates it per-field against
// {card,printing}FieldRules at runtime.
export const ACCEPT_CARD_FIELDS = [
  "name",
  "types",
  "superTypes",
  "domains",
  "might",
  "energy",
  "power",
  "mightBonus",
  "tags",
  "maxCopiesOverride",
  "additionalLegendCount",
  "comment",
] as const;

export const ACCEPT_PRINTING_FIELDS = [
  "shortCode",
  "setId",
  "rarity",
  "artVariant",
  "isSigned",
  "isOvernumbered",
  "markerSlugs",
  "distributionChannelSlugs",
  "finish",
  "size",
  "artist",
  "publicCode",
  "printedRulesText",
  "printedEffectText",
  "flavorText",
  "language",
  "printedName",
  "printedYear",
  "releasedAt",
  "releasePrecision",
  "announcedAt",
  "comment",
] as const;

function blankRejected(rule: z.ZodType): boolean {
  return !rule.safeParse(null).success && !rule.safeParse([]).success;
}

function requiredFields<TField extends string>(
  fields: readonly TField[],
  rules: Partial<Record<string, z.ZodType>>,
): TField[] {
  return fields.filter((field) => {
    const rule = rules[field];
    return rule !== undefined && blankRejected(rule);
  });
}

export const REQUIRED_CARD_FIELD_KEYS: readonly AcceptCardField[] = requiredFields(
  ACCEPT_CARD_FIELDS,
  cardFieldRules,
);

export const REQUIRED_PRINTING_FIELD_KEYS: readonly AcceptPrintingField[] = requiredFields(
  ACCEPT_PRINTING_FIELDS,
  printingFieldRules,
);

const dismissedValueTarget = z.object({
  kind: z.enum(["card", "printing"]),
  candidateId: z.uuid(),
  field: z.string().min(1).max(64),
});

export type DismissedValueTarget = z.infer<typeof dismissedValueTarget>;

const dismissedValueRowSchema = dismissedValueTarget.extend({
  provider: z.string(),
  cardName: z.string(),
  shortCode: z.string().nullable(),
  value: dismissedValueSchema,
});

export type DismissedValueRow = z.infer<typeof dismissedValueRowSchema>;

const acceptCardFieldBodySchema = z.object({
  field: z.enum(ACCEPT_CARD_FIELDS),
  value: z.unknown(),
  source: z.enum(["provider", "manual"]).default("manual"),
  expected: z.unknown().optional(),
});

const acceptPrintingFieldBodySchema = z.object({
  field: z.enum(ACCEPT_PRINTING_FIELDS),
  value: z.unknown(),
  source: z.enum(["provider", "manual"]).default("manual"),
  side: printingSideSchema.default(1),
  faceId: z.uuid().optional(),
  expected: z.unknown().optional(),
});

export type AcceptCardFieldBody = z.infer<typeof acceptCardFieldBodySchema>;
export type AcceptPrintingFieldBody = z.infer<typeof acceptPrintingFieldBodySchema>;

const acceptFieldResultSchema = z.object({ written: z.boolean() });

/** The error code an accept-field write answers when the field no longer holds `expected`. */
export const FIELD_CHANGED = "FIELD_CHANGED";

const fieldChangedError = {
  [FIELD_CHANGED]: { status: 409, message: "Changed since, not undone" },
} as const;

export type AcceptFieldResult = z.infer<typeof acceptFieldResultSchema>;

export type AcceptCardField = AcceptCardFieldBody["field"];
export type AcceptPrintingField = AcceptPrintingFieldBody["field"];

const acceptCardFieldSet: ReadonlySet<string> = new Set(ACCEPT_CARD_FIELDS);
const acceptPrintingFieldSet: ReadonlySet<string> = new Set(ACCEPT_PRINTING_FIELDS);

export function isAcceptCardField(key: string): key is AcceptCardField {
  return acceptCardFieldSet.has(key);
}

export function isAcceptPrintingField(key: string): key is AcceptPrintingField {
  return acceptPrintingFieldSet.has(key);
}

export const cardFieldsSchema = z.object({
  id: cardFieldRules.slug,
  name: cardFieldRules.name,
  types: cardFieldRules.types,
  superTypes: cardFieldRules.superTypes.optional(),
  domains: cardFieldRules.domains,
  might: cardFieldRules.might.optional(),
  energy: cardFieldRules.energy.optional(),
  power: cardFieldRules.power.optional(),
  mightBonus: cardFieldRules.mightBonus.optional(),
  tags: cardFieldRules.tags.optional(),
});

const createPrintingFieldsSchema = z.object({
  shortCode: printingFieldRules.shortCode,
  setId: setFieldRules.slug,
  setName: setFieldRules.name.optional().nullable(),
  rarity: printingFieldRules.rarity,
  artVariant: printingFieldRules.artVariant.optional(),
  isSigned: z.boolean().optional(),
  isOvernumbered: z.boolean().optional(),
  markerSlugs: z.array(z.string().min(1)).optional().default([]),
  distributionChannelSlugs: z.array(z.string().min(1)).optional().default([]),
  finish: printingFieldRules.finish.optional(),
  size: printingFieldRules.size.optional(),
  artist: printingFieldRules.artist,
  publicCode: printingFieldRules.publicCode,
  printedRulesText: printingFieldRules.printedRulesText.optional(),
  printedEffectText: printingFieldRules.printedEffectText.optional(),
  flavorText: printingFieldRules.flavorText.optional(),
  imageUrl: candidatePrintingFieldRules.imageUrl.optional(),
  language: printingFieldRules.language.optional(),
  printedName: z.string().min(1).optional().nullable(),
  printedYear: printingFieldRules.printedYear.optional(),
});

export const acceptPrintingFieldsSchema = createPrintingFieldsSchema.extend({
  id: z.string().optional(),
  setId: setFieldRules.slug.optional(),
});

const MAX_ACCEPT_PRINTING_GROUPS = 100;

const candidatePrintingIdsSchema = z.array(z.uuid()).max(MAX_BATCH_CHECK_IDS);

/** A side's own printed fields; size and channels belong to the printing, on its own side. */
export const sidePrintingFieldsSchema = acceptPrintingFieldsSchema.omit({
  size: true,
  distributionChannelSlugs: true,
});

const acceptOwnSideSchema = z.strictObject({
  printingFields: acceptPrintingFieldsSchema,
  candidatePrintingIds: candidatePrintingIdsSchema,
});

/** A face the catalog lists, or a new face on any card. */
export const acceptPairedSideSchema = z.union([
  z.strictObject({ faceId: z.uuid() }),
  z.strictObject({
    cardId: z.uuid(),
    printingFields: sidePrintingFieldsSchema,
    candidatePrintingIds: candidatePrintingIdsSchema,
  }),
]);

export type AcceptPairedSide = z.infer<typeof acceptPairedSideSchema>;

/** The side on the card being accepted comes first; a two-sided printing adds the side paired with it. */
const acceptPrintingGroupSchema = z.strictObject({
  sides: z.union([
    z.tuple([acceptOwnSideSchema]),
    z.tuple([acceptOwnSideSchema, acceptPairedSideSchema]),
  ]),
});

export type AcceptPrintingGroup = z.infer<typeof acceptPrintingGroupSchema>;

const skippedPrintingSchema = z.object({ shortCode: z.string(), reason: z.string() });

// Value constraints are checked per-card in the ingest service so individual
// bad cards skip gracefully.
const nullStr = z.string().nullable().optional().default(null);

export const ingestPrintingSchema = z
  .object({
    short_code: z.string(),
    set_id: nullStr,
    set_name: nullStr,
    rarity: nullStr,
    art_variant: nullStr,
    is_signed: z.boolean().optional().default(false),
    is_overnumbered: z.boolean().optional().default(false),
    marker_slugs: z.array(z.string().min(1)).optional().default([]),
    distribution_channel_slugs: z.array(z.string().min(1)).optional().default([]),
    finish: nullStr,
    size: nullStr,
    artist: nullStr,
    public_code: nullStr,
    printed_rules_text: nullStr,
    printed_effect_text: nullStr,
    image_url: nullStr,
    flavor_text: nullStr,
    external_id: z.string(),
    extra_data: z.unknown().nullable().optional().default(null),
    language: nullStr,
    printed_name: nullStr,
    // `printings.printed_year` is a smallint; an out-of-range value would
    // otherwise only surface as an opaque insert error.
    printed_year: printingFieldRules.printedYear.optional().default(null),
    // `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; a missing precision follows the date's shape.
    released_at: nullStr,
    release_precision: printingFieldRules.releasePrecision.optional().default(null),
    announced_at: printingFieldRules.announcedAt.optional().default(null),
  })
  .superRefine((printing, ctx) => {
    if (parseReleaseInput(printing.released_at, printing.release_precision) === null) {
      ctx.addIssue({
        code: "custom",
        path: ["released_at"],
        message: "Use YYYY, YYYY-MM or YYYY-MM-DD, no finer than release_precision.",
      });
    }
  });

const ingestCardFieldsObject = z.object({
  name: candidateCardFieldRules.name,
  types: candidateCardFieldRules.types.optional().default([]),
  // Legacy single-type wire field from older scraper exports; folded into
  // `types` by the transform below.
  type: z.string().min(1).nullable().optional().default(null),
  super_types: z.array(z.string()).optional().default([]),
  domains: z.array(z.string()).optional().default([]),
  might: candidateCardFieldRules.might.optional().default(null),
  energy: candidateCardFieldRules.energy.optional().default(null),
  power: candidateCardFieldRules.power.optional().default(null),
  might_bonus: candidateCardFieldRules.mightBonus.optional().default(null),
  rules_text: candidateCardFieldRules.rulesText.optional().default(null),
  effect_text: candidateCardFieldRules.effectText.optional().default(null),
  tags: z.array(z.string()).optional().default([]),
  short_code: candidateCardFieldRules.shortCode.optional().default(null),
  external_id: candidateCardFieldRules.externalId,
  extra_data: candidateCardFieldRules.extraData.optional().default(null),
});

export const ingestCardFieldsSchema = ingestCardFieldsObject.transform(({ type, ...rest }) => ({
  ...rest,
  types: rest.types.length > 0 ? rest.types : type === null ? [] : [type],
}));

/** Snake_case wire shape. */
export type IngestPrinting = z.infer<typeof ingestPrintingSchema>;
export type IngestCard = z.infer<typeof ingestCardFieldsSchema> & {
  printings: IngestPrinting[];
};

export const uploadCandidatesSchema = z.object({
  provider: z.string().min(1),
  candidates: z
    .array(
      z
        .object({ card: ingestCardFieldsSchema, printings: z.array(ingestPrintingSchema) })
        .transform(({ card, printings }) => ({ ...card, printings })),
    )
    .min(1),
});

export type UploadCandidatesBody = z.input<typeof uploadCandidatesSchema>;

// Kept in sync with `uploadCandidatesSchema` by a round-trip integration test.
// `comment` is a curator note and deliberately does not round-trip.
const candidateExportCardSchema = z.object({
  name: z.string(),
  types: z.array(z.string()),
  super_types: z.array(z.string()),
  domains: z.array(z.string()),
  might: z.number().nullable(),
  energy: z.number().nullable(),
  power: z.number().nullable(),
  might_bonus: z.number().nullable(),
  rules_text: z.string().nullable(),
  effect_text: z.string().nullable(),
  tags: z.array(z.string()),
  short_code: z.string().nullable(),
  external_id: z.string(),
  extra_data: z.unknown().nullable(),
  comment: z.string().nullable(),
});

const candidateExportPrintingSchema = z.object({
  short_code: z.string(),
  set_id: z.string().nullable(),
  set_name: z.string().nullable(),
  rarity: z.string().nullable(),
  art_variant: z.string().nullable(),
  is_signed: z.boolean(),
  is_overnumbered: z.boolean(),
  finish: z.string().nullable(),
  artist: z.string().nullable(),
  public_code: z.string().nullable(),
  printed_rules_text: z.string().nullable(),
  printed_effect_text: z.string().nullable(),
  image_url: z.string().nullable(),
  flavor_text: z.string().nullable(),
  external_id: z.string(),
  extra_data: z.unknown().nullable(),
  language: z.string().nullable(),
  printed_name: z.string().nullable(),
  printed_year: z.number().nullable(),
  marker_slugs: z.array(z.string()).optional(),
  distribution_channel_slugs: z.array(z.string()).optional(),
  size: z.string().optional(),
  comment: z.string().nullable(),
});

export const candidateExportDocumentSchema = z.array(
  z.object({
    card: candidateExportCardSchema,
    printings: z.array(candidateExportPrintingSchema),
  }),
);

const uploadDetailSchema = z.object({ name: z.string(), shortCode: z.string().nullable() });
const uploadDiffSchema = uploadDetailSchema.extend({
  fields: z.array(z.object({ field: z.string(), from: diffValueSchema, to: diffValueSchema })),
});
export const uploadCandidatesResponseSchema = z.object({
  provider: z.string(),
  newCards: z.number(),
  removedCards: z.number(),
  updates: z.number(),
  unchanged: z.number(),
  newPrintings: z.number(),
  removedPrintings: z.number(),
  printingUpdates: z.number(),
  printingsUnchanged: z.number(),
  errors: z.array(z.string()),
  newCardDetails: z.array(uploadDetailSchema),
  removedCardDetails: z.array(uploadDetailSchema),
  updatedCards: z.array(uploadDiffSchema),
  newPrintingDetails: z.array(uploadDetailSchema),
  removedPrintingDetails: z.array(uploadDetailSchema),
  updatedPrintings: z.array(uploadDiffSchema),
});

export type UploadCandidatesResponse = z.infer<typeof uploadCandidatesResponseSchema>;

export type CreateCardBody = z.infer<typeof cardFieldsSchema>;
export type CreatePrintingBody = z.infer<typeof createPrintingFieldsSchema>;
export interface AcceptNewCardBody {
  cardFields: CreateCardBody;
}
export interface AcceptPrintingBody {
  printingFields: z.infer<typeof acceptPrintingFieldsSchema>;
  candidatePrintingIds: string[];
}

/**
 * oRPC contract for the admin card mutations (mounted under
 * `/api/admin/v1/cards`, admin-gated by the mount). Body fields ride alongside
 * any `{...}` path param (oRPC compact input).
 */
export const adminCardMutationsContract = {
  checkCandidateCard: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/{candidateCardId}/check`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Candidate card not found" } })
    .input(candidateCardIdParam),
  uncheckCandidateCard: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/{candidateCardId}/uncheck`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Candidate card not found" } })
    .input(candidateCardIdParam),
  checkAllCandidatePrintings: authedRoute
    .route({ method: "POST", path: `${CARDS}/candidate-printings/check-all`, tags: [TAG] })
    .input(
      z.object({
        printingId: z.uuid().optional(),
        extraIds: z.array(z.uuid()).optional(),
      }),
    )
    .output(updatedCountOutput),
  checkCandidatePrinting: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-printings/{id}/check`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Candidate printing not found" } })
    .input(cpIdParam),
  uncheckCandidatePrinting: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-printings/{id}/uncheck`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Candidate printing not found" } })
    .input(cpIdParam),
  listDismissedCandidateValues: authedRoute
    .route({ method: "GET", path: `${CARDS}/candidate-values/dismissed`, tags: [TAG] })
    .output(z.object({ items: z.array(dismissedValueRowSchema) })),
  dismissCandidateValue: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-values/dismiss`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Source entry not found" } })
    .input(dismissedValueTarget.extend({ value: dismissedValueSchema })),
  restoreCandidateValue: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-values/restore`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Source entry not found" } })
    .input(dismissedValueTarget),
  uncheckCandidatePrintings: authedRoute
    .route({ method: "POST", path: `${CARDS}/candidate-printings/uncheck-batch`, tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Candidate printing not found" } })
    .input(z.object({ candidatePrintingIds: z.array(z.uuid()).min(1).max(MAX_BATCH_CHECK_IDS) }))
    .output(updatedCountOutput),
  checkAllForCard: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/check-all`, tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Card or candidate card not found" } })
    .input(
      cardIdParam.extend({
        candidateCardIds: z.array(z.uuid()).max(MAX_BATCH_CHECK_IDS).optional(),
      }),
    )
    .output(updatedCountOutput.extend({ candidateCardIds: z.array(z.string()) })),
  checkPass: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/check-pass`, tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Card or candidate not found" } })
    .input(
      cardIdParam
        .extend({
          candidateCardIds: z.array(z.uuid()).max(MAX_BATCH_CHECK_IDS),
          candidatePrintingIds: z.array(z.uuid()).max(MAX_BATCH_CHECK_IDS),
        })
        .refine(
          (input) => input.candidateCardIds.length > 0 || input.candidatePrintingIds.length > 0,
          { message: "Nothing to check" },
        ),
    )
    .output(z.object({ cardsUpdated: z.number(), printingsUpdated: z.number() })),
  uncheckCandidateCards: authedRoute
    .route({ method: "POST", path: `${CARDS}/candidate-cards/uncheck-batch`, tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Candidate card not found" } })
    .input(z.object({ candidateCardIds: z.array(z.uuid()).min(1).max(MAX_BATCH_CHECK_IDS) }))
    .output(updatedCountOutput),
  patchCandidatePrinting: authedRoute
    .route({
      method: "PATCH",
      path: `${CARDS}/candidate-printings/{id}`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["card-review"] })
    .errors({
      NOT_FOUND: { message: "Candidate printing not found" },
      BAD_REQUEST: { message: "No valid fields to update" },
    })
    .input(cpIdParam.extend(patchCandidatePrintingFields)),
  deleteCandidatePrinting: authedRoute
    .route({
      method: "DELETE",
      path: `${CARDS}/candidate-printings/{id}`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Candidate printing not found" } })
    .input(cpIdParam),
  copyCandidatePrinting: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-printings/{id}/copy`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      NOT_FOUND: { message: "Candidate printing or target printing not found" },
    })
    .input(cpIdParam.extend({ printingId: z.uuid() })),
  linkCandidatePrintings: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-printings/link`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ BAD_REQUEST: { message: "At least one candidate printing ID is required" } })
    .input(
      z.object({
        candidatePrintingIds: z.array(z.uuid()),
        printingId: z.uuid().nullable(),
      }),
    ),
  relinkCandidatePrintings: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidate-printings/relink`,
      tags: [TAG],
    })
    .output(z.object({ examined: z.number(), linked: z.number() })),
  checkMatchingCandidates: authedRoute
    .route({
      method: "POST",
      path: `${CARDS}/candidates/check-matching`,
      tags: [TAG],
      successStatus: 202,
    })
    .output(z.object({ runId: z.string(), status: z.enum(["running", "already_running"]) })),
  renameCard: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/rename`, tags: [TAG], successStatus: 204 })
    .errors({
      NOT_FOUND: { message: "Card not found" },
      BAD_REQUEST: { message: "New card ID is required" },
    })
    .input(cardIdParam.extend({ newId: z.string() })),
  deletePrinting: authedRoute
    .route({
      method: "DELETE",
      path: `${CARDS}/printing/{printingId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      NOT_FOUND: { message: "Printing not found" },
      BAD_REQUEST: { message: "Printing cannot be deleted" },
    })
    .input(printingIdParam),
  deleteCard: authedRoute
    .route({
      method: "DELETE",
      path: `${CARDS}/{cardId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      NOT_FOUND: { message: "Card not found" },
      CONFLICT: { message: "Card is still referenced and cannot be deleted" },
    })
    .input(cardIdParam),
  checkByProvider: authedRoute
    .route({ method: "POST", path: `${CARDS}/by-provider/{provider}/check`, tags: [TAG] })
    .errors({ BAD_REQUEST: { message: "Provider name is required" } })
    .input(providerParam)
    .output(z.object({ cardsChecked: z.number(), printingsChecked: z.number() })),
  deleteByProvider: authedRoute
    .route({ method: "DELETE", path: `${CARDS}/by-provider/{provider}`, tags: [TAG] })
    .errors({ BAD_REQUEST: { message: "Provider name is required" } })
    .input(providerParam)
    .output(z.object({ provider: z.string(), deleted: z.number() })),
  upsertErrata: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/errata`, tags: [TAG], successStatus: 204 })
    .input(
      cardIdParam
        .extend({
          language: cardErrataFieldRules.language,
          announcementId: cardErrataFieldRules.announcementId.optional().default(null),
          correctedRulesText: cardErrataFieldRules.correctedRulesText,
          correctedEffectText: cardErrataFieldRules.correctedEffectText,
          source: cardErrataFieldRules.source.optional().default(null),
          sourceUrl: cardErrataFieldRules.sourceUrl.optional().default(null),
          effectiveDate: cardErrataFieldRules.effectiveDate.optional().default(null),
        })
        .refine(
          (input) => hasOneErrataOrigin({ ...input, announced: input.announcementId !== null }),
          { message: ERRATA_ORIGIN_MESSAGE },
        ),
    ),
  deleteErrata: authedRoute
    .route({ method: "DELETE", path: `${CARDS}/{cardId}/errata`, tags: [TAG], successStatus: 204 })
    .input(cardIdParam.extend({ language: cardErrataFieldRules.language })),
  acceptField: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/accept-field`, tags: [TAG] })
    .meta({ adminSections: ["card-review"] })
    .errors(fieldChangedError)
    .input(cardIdParam.extend(acceptCardFieldBodySchema.shape))
    .output(acceptFieldResultSchema),
  acceptPrintingField: authedRoute
    .route({ method: "POST", path: `${CARDS}/printing/{printingId}/accept-field`, tags: [TAG] })
    .meta({ adminSections: ["card-review"] })
    .errors({ NOT_FOUND: { message: "Printing or set not found" }, ...fieldChangedError })
    .input(printingIdParam.extend(acceptPrintingFieldBodySchema.shape))
    .output(acceptFieldResultSchema),
  uploadErrata: authedRoute
    .route({ method: "POST", path: `${CARDS}/errata/upload`, tags: [TAG] })
    .input(
      z.object({
        dryRun: z.boolean().optional().default(false),
        entries: z.array(uploadErrataEntrySchema).min(1),
      }),
    )
    .output(uploadErrataResponseSchema),
  acceptNewCard: authedRoute
    .route({ method: "POST", path: `${CARDS}/new/{name}/accept`, tags: [TAG], successStatus: 204 })
    .meta({ adminSections: ["card-review"] })
    .input(z.object({ name: z.string(), cardFields: cardFieldsSchema })),
  acceptFavoriteNewCard: authedRoute
    .route({ method: "POST", path: `${CARDS}/new/{name}/accept-favorites`, tags: [TAG] })
    .input(z.object({ name: z.string() }))
    .output(
      z.object({
        cardSlug: z.string(),
        printingsCreated: z.number(),
        skipped: z.array(skippedPrintingSchema),
      }),
    ),
  acceptFavoritePrintings: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardSlug}/accept-favorite-printings`, tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Card not found" } })
    .input(z.object({ cardSlug: z.string() }))
    .output(z.object({ printingsCreated: z.number(), skipped: z.array(skippedPrintingSchema) })),
  linkUnmatched: authedRoute
    .route({ method: "POST", path: `${CARDS}/new/{name}/link`, tags: [TAG], successStatus: 204 })
    .errors({
      NOT_FOUND: { message: "Target card not found" },
    })
    .input(z.object({ name: z.string(), cardId: z.uuid() })),
  acceptPrinting: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/accept-printing`, tags: [TAG] })
    .meta({ adminSections: ["card-review"] })
    .errors({
      NOT_FOUND: { message: "Card or printing not found" },
      BAD_REQUEST: { message: "Invalid printing fields" },
      CONFLICT: { message: "Printing already exists" },
    })
    .input(cardIdParam.extend(acceptPrintingGroupSchema.shape).strict())
    .output(z.object({ printingId: z.string() })),
  acceptPrintings: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/accept-printings`, tags: [TAG] })
    .meta({ adminSections: ["card-review"] })
    .errors({
      NOT_FOUND: { message: "Card or printing not found" },
      BAD_REQUEST: { message: "Invalid printing fields" },
      CONFLICT: { message: "Printing already exists" },
    })
    .input(
      cardIdParam.extend({
        groups: z.array(acceptPrintingGroupSchema).min(1).max(MAX_ACCEPT_PRINTING_GROUPS),
      }),
    )
    .output(z.object({ printingIds: z.array(z.string()) })),
  createCard: authedRoute
    .route({ method: "POST", path: `${CARDS}/create`, tags: [TAG] })
    .input(cardFieldsSchema)
    .output(z.object({ cardSlug: z.string() })),
  createPrinting: authedRoute
    .route({ method: "POST", path: `${CARDS}/{cardId}/printings`, tags: [TAG] })
    .errors({
      NOT_FOUND: { message: "Card or set not found" },
      BAD_REQUEST: { message: "Invalid printing fields" },
      CONFLICT: { message: "Printing already exists" },
    })
    .input(cardIdParam.extend(createPrintingFieldsSchema.shape))
    .output(z.object({ printingId: z.string() })),
  upload: authedRoute
    .route({ method: "POST", path: `${CARDS}/upload`, tags: [TAG] })
    .input(uploadCandidatesSchema)
    .output(uploadCandidatesResponseSchema),
};

export type AdminCardMutationsContract = typeof adminCardMutationsContract;

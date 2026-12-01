import { cardFieldRules, printingFieldRules } from "@openrift/shared/db-field-rules";
import { isoDate, isoDateTime } from "@openrift/shared/schemas";
import { z } from "zod";

import { authedRoute } from "../_base.js";
import { imageQuadSchema } from "./card-images.js";
import { secondSidePrintingFieldsSchema } from "./card-mutations.js";

const TAG = "Admin - Printing Desk";

const BASE = "/api/admin/v1/printing-desk";

const printingIdParam = z.object({ printingId: z.uuid() });
const cardSlugParam = z.object({ cardSlug: cardFieldRules.slug });

export const deskReleasePrecisionSchema = z.enum(["day", "month", "quarter", "year"]);

/**
 * `shortCode` and `artist` are optional on input only: the server derives the
 * code from `codeTba` and the artist from the base printing.
 */
export const deskPrintingFieldsSchema = z
  .object({
    setId: z.uuid(),
    distributionChannelSlugs: z.array(z.string().min(1)),
    markerSlugs: z.array(z.string().min(1)),
    codeTba: z.boolean(),
    shortCode: printingFieldRules.shortCode.optional(),
    finish: printingFieldRules.finish,
    language: printingFieldRules.language,
    size: printingFieldRules.size,
    artist: printingFieldRules.artist.optional(),
    announcedAt: isoDate.nullable(),
    releasedAt: isoDate.nullable(),
    releasePrecision: deskReleasePrecisionSchema.nullable(),
    comment: printingFieldRules.comment,
    flavorText: printingFieldRules.flavorText.optional(),
  })
  .strict();

export const deskSharedPrintingSchema = z.object({
  printingId: z.string(),
  side: z.union([z.literal(1), z.literal(2)]),
  slug: z.string(),
  cardSlug: z.string(),
  publicCode: z.string(),
});

export const deskSecondSideSchema = z.object({
  faceId: z.string(),
  cardName: z.string(),
  cardSlug: z.string(),
  setId: z.string(),
  setName: z.string(),
  shortCode: z.string(),
  publicCode: z.string(),
  rarity: z.string(),
  finish: z.string(),
  language: z.string(),
  artist: z.string(),
  markerSlugs: z.array(z.string()),
  sharedWith: z.array(deskSharedPrintingSchema),
});

export const deskPrintingRowSchema = z.object({
  printingId: z.string(),
  slug: z.string(),
  cardId: z.string(),
  cardSlug: z.string(),
  cardName: z.string(),
  cardType: z.string(),
  setId: z.string(),
  setName: z.string(),
  setSlug: z.string(),
  shortCode: z.string(),
  publicCode: z.string(),
  rarity: z.string(),
  finish: z.string(),
  language: z.string(),
  size: z.string(),
  artist: z.string(),
  markerSlugs: z.array(z.string()),
  distributionChannelSlugs: z.array(z.string()),
  announcedAt: z.string().nullable(),
  releasedAt: z.string().nullable(),
  releasePrecision: deskReleasePrecisionSchema.nullable(),
  setReleasedAt: z.string().nullable(),
  setReleasePrecision: deskReleasePrecisionSchema.nullable(),
  comment: z.string().nullable(),
  flavorText: z.string().nullable(),
  imageCount: z.number(),
  faceId: z.string(),
  side: z.union([z.literal(1), z.literal(2)]),
  secondSide: deskSecondSideSchema.nullable(),
  sharedWith: z.array(deskSharedPrintingSchema),
  activeImageFileId: z.string().nullable(),
  activeImageUrl: z.string().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  canEdit: z.boolean(),
});

/**
 * `url` is the rehosted file when there is one, else the original source URL.
 * `canDelete` is false for an image someone else uploaded, unless the caller is an admin.
 */
export const deskImageSchema = z.object({
  printingImageId: z.string(),
  imageFileId: z.string(),
  url: z.string(),
  isActive: z.boolean(),
  rotation: z.number(),
  face: z.enum(["front", "back"]),
  credit: z.string().nullable(),
  quad: imageQuadSchema.nullable(),
  canDelete: z.boolean(),
});

const deskUpdateImageInputSchema = z
  .object({
    imageFileId: z.uuid(),
    credit: z.string().trim().min(1).max(120).nullable().optional(),
  })
  .strict();

const deskSetImageFaceInputSchema = z
  .object({ printingImageId: z.uuid(), printingId: z.uuid(), face: z.enum(["front", "back"]) })
  .strict();

export const deskCardSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  types: z.array(z.string()),
  domains: z.array(z.string()),
});

const deskListInputSchema = z.object({ mode: z.enum(["mine", "all"]) });
const deskListOutputSchema = z.object({ printings: z.array(deskPrintingRowSchema) });

const deskCardPrintingsOutputSchema = z.object({
  card: deskCardSchema,
  printings: z.array(deskPrintingRowSchema),
});

const deskGetOutputSchema = z.object({
  printing: deskPrintingRowSchema,
  images: z.array(deskImageSchema),
});

/** `duplicateFrom` copies the source's art variant, signed, overnumbered and public code unless given. */
const deskCreateInputSchema = deskPrintingFieldsSchema.extend({
  cardId: z.uuid(),
  basePrintingId: z.uuid().optional(),
  duplicateFrom: z.uuid().optional(),
  rarity: printingFieldRules.rarity.optional(),
  artVariant: printingFieldRules.artVariant.optional(),
  isSigned: printingFieldRules.isSigned.optional(),
  isOvernumbered: printingFieldRules.isOvernumbered.optional(),
  publicCode: printingFieldRules.publicCode.optional(),
  secondSide: z
    .union([
      z.strictObject({ faceId: z.uuid() }),
      z.strictObject({
        cardId: z.uuid(),
        printingFields: secondSidePrintingFieldsSchema.omit({ id: true, imageUrl: true }),
      }),
    ])
    .optional(),
});
const deskCreateOutputSchema = z.object({ printingId: z.string() });

const deskSetSecondSideInputSchema = printingIdParam.extend({ faceId: z.uuid() }).strict();

/** `side: 2` sends the printed fields to the second side; physical fields ignore it. */
const deskUpdateInputSchema = printingIdParam
  .extend(deskPrintingFieldsSchema.partial().shape)
  .extend({ side: z.union([z.literal(1), z.literal(2)]).optional() })
  .strict();

export const adminPrintingDeskContract = {
  list: authedRoute
    .route({ method: "GET", path: `${BASE}/printings`, tags: [TAG] })
    .meta({ adminSections: ["printing-desk"] })
    .input(deskListInputSchema)
    .output(deskListOutputSchema),

  // Every printing of the card, in every language, not only the desk's own.
  cardPrintings: authedRoute
    .route({ method: "GET", path: `${BASE}/cards/{cardSlug}`, tags: [TAG] })
    .meta({ adminSections: ["card-review", "printing-desk"] })
    .errors({ NOT_FOUND: { message: "Card not found" } })
    .input(cardSlugParam)
    .output(deskCardPrintingsOutputSchema),

  get: authedRoute
    .route({ method: "GET", path: `${BASE}/printings/{printingId}`, tags: [TAG] })
    .meta({ adminSections: ["card-review", "printing-desk"] })
    .errors({ NOT_FOUND: { message: "Printing not found" } })
    .input(printingIdParam.extend({ side: z.coerce.number().int().min(1).max(2).optional() }))
    .output(deskGetOutputSchema),

  create: authedRoute
    .route({ method: "POST", path: `${BASE}/printings`, tags: [TAG], successStatus: 201 })
    .meta({ adminSections: ["printing-desk"] })
    .errors({
      NOT_FOUND: { message: "Card or set not found" },
      BAD_REQUEST: { message: "Invalid printing fields" },
      CONFLICT: { message: "Printing already exists" },
    })
    .input(deskCreateInputSchema)
    .output(deskCreateOutputSchema),

  // Scoped like the image writes: any promo, plus whatever the caller added.
  // Omit a field to leave it unchanged.
  update: authedRoute
    .route({
      method: "PATCH",
      path: `${BASE}/printings/{printingId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["printing-desk"] })
    .errors({
      NOT_FOUND: { message: "Printing not found" },
      BAD_REQUEST: { message: "Invalid printing fields" },
      CONFLICT: { message: "Printing already exists" },
      FORBIDDEN: { message: "That printing is outside the desk" },
    })
    .input(deskUpdateInputSchema),

  setSecondSide: authedRoute
    .route({
      method: "PUT",
      path: `${BASE}/printings/{printingId}/second-side`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["printing-desk"] })
    .errors({
      NOT_FOUND: { message: "Printing not found" },
      BAD_REQUEST: { message: "The two faces must be different" },
      CONFLICT: { message: "Users hold or point at this printing" },
      FORBIDDEN: { message: "That printing is outside the desk" },
    })
    .input(deskSetSecondSideInputSchema),

  removeSecondSide: authedRoute
    .route({
      method: "DELETE",
      path: `${BASE}/printings/{printingId}/second-side`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["printing-desk"] })
    .errors({
      NOT_FOUND: { message: "Printing not found" },
      BAD_REQUEST: { message: "That face is not on the printing" },
      CONFLICT: { message: "Users hold or point at this printing" },
      FORBIDDEN: { message: "That printing is outside the desk" },
    })
    .input(deskSetSecondSideInputSchema),

  // Not ownership-gated: the credit belongs to the file, and any grant holder
  // may correct it. Omit a field to leave it unchanged; `null` clears it.
  updateImage: authedRoute
    .route({
      method: "PATCH",
      path: `${BASE}/images/{imageFileId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["printing-desk"] })
    .errors({
      NOT_FOUND: { message: "Image file not found" },
      BAD_REQUEST: { message: "Invalid credit fields" },
    })
    .input(deskUpdateImageInputSchema),

  // Not ownership-gated, like `updateImage`. Moving a file to the other side
  // clears its active flag, so the side is picked again afterwards.
  setImageFace: authedRoute
    .route({
      method: "PATCH",
      path: `${BASE}/printing-images/{printingImageId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .meta({ adminSections: ["printing-desk"] })
    .errors({ NOT_FOUND: { message: "Printing image not found" } })
    .input(deskSetImageFaceInputSchema),
};

export type AdminPrintingDeskContract = typeof adminPrintingDeskContract;

export type DeskReleasePrecision = z.infer<typeof deskReleasePrecisionSchema>;
export type DeskPrintingFields = z.infer<typeof deskPrintingFieldsSchema>;
export type DeskPrintingRow = z.infer<typeof deskPrintingRowSchema>;
export type DeskSecondSide = z.infer<typeof deskSecondSideSchema>;
export type DeskSharedPrinting = z.infer<typeof deskSharedPrintingSchema>;
export type DeskSetSecondSideInput = z.infer<typeof deskSetSecondSideInputSchema>;
export type DeskImage = z.infer<typeof deskImageSchema>;
export type DeskCard = z.infer<typeof deskCardSchema>;
export type DeskListInput = z.infer<typeof deskListInputSchema>;
export type DeskListOutput = z.infer<typeof deskListOutputSchema>;
export type DeskCardPrintingsInput = z.infer<typeof cardSlugParam>;
export type DeskCardPrintingsOutput = z.infer<typeof deskCardPrintingsOutputSchema>;
export type DeskGetInput = z.infer<typeof printingIdParam>;
export type DeskGetOutput = z.infer<typeof deskGetOutputSchema>;
export type DeskCreateInput = z.infer<typeof deskCreateInputSchema>;
export type DeskCreateOutput = z.infer<typeof deskCreateOutputSchema>;
export type DeskUpdateInput = z.infer<typeof deskUpdateInputSchema>;
export type DeskUpdateImageInput = z.infer<typeof deskUpdateImageInputSchema>;
export type DeskSetImageFaceInput = z.infer<typeof deskSetImageFaceInputSchema>;

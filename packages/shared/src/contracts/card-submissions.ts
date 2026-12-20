import { keysetCursorSchema } from "@openrift/shared/schemas";
import { z } from "zod";

import { contributionCardSchema, contributionPrintingSchema } from "../contribute-schema.js";
import { authedRoute } from "./_base.js";
import { imageQuadSchema, imageRotationSchema } from "./admin/card-images.js";

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/u;

/** The candidate provider every in-app submission is ingested under. */
export const USER_SUBMISSION_PROVIDER = "usersubmission";

/** The server generates `external_id` (`<slug>--<dateStamp>--<userId>`); it never trusts the client for it. */
export const cardSubmissionCardSchema = contributionCardSchema.omit({ external_id: true });
/** Crop and orientation for an uploaded photo, applied when the image is accepted: straighten first, then rotate. */
export const submissionImageEditSchema = z
  .object({ quad: imageQuadSchema.nullable(), rotation: imageRotationSchema })
  .strict();

const submissionSideFieldsSchema = contributionPrintingSchema
  .omit({ external_id: true })
  .extend({ image_edit: submissionImageEditSchema.optional() });

/**
 * One printed side. A side the catalog lists is named by its face; any other side is described,
 * with its own card when it is not the card the submission is about.
 */
export const submissionSideSchema = z.union([
  z
    .object({
      face_id: z.uuid(),
      image_url: submissionSideFieldsSchema.shape.image_url,
      image_edit: submissionImageEditSchema.optional(),
    })
    .strict(),
  submissionSideFieldsSchema.extend({ card: cardSubmissionCardSchema.optional() }).strict(),
]);

export const cardSubmissionPrintingSchema = z
  .object({
    printing_id: z.uuid().optional(),
    sides: z.array(submissionSideSchema).min(1).max(2),
  })
  .strict();

export const cardSubmissionSchema = z
  .object({
    slug: z.string().regex(SLUG_PATTERN, {
      message: "Slug must be lowercase letters, digits, and hyphens.",
    }),
    card: cardSubmissionCardSchema,
    // May be empty: the correction flow drops printings the contributor never
    // touched, so a card-level-only fix legitimately carries none.
    printings: z.array(cardSubmissionPrintingSchema).max(50),
    submissionNote: z.string().trim().min(1).max(2000).nullable().optional().default(null),
  })
  .strict();

export const cardSubmissionResponseSchema = z.object({ ok: z.literal(true) });

export const cardSubmissionKindSchema = z.enum(["new_card", "correction", "image"]);

/** `not_applied` and `rejected` read similarly to the contributor, but only `rejected` is a signal about the user. */
export const cardSubmissionStatusSchema = z.enum([
  "pending",
  "accepted",
  "already_correct",
  "not_applied",
  "rejected",
]);

export const cardSubmissionReasonSchema = z.enum([
  "duplicate",
  "already_correct",
  "unverified",
  "not_a_card",
  "bad_image",
  "other",
]);

export const cardSubmissionsQuerySchema = z.object({
  cursor: keysetCursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const cardSubmissionStatusResponseSchema = z.object({
  id: z.string(),
  kind: cardSubmissionKindSchema,
  cardName: z.string(),
  /** Set once there is a card to link to, which for a new card means accepted. */
  cardSlug: z.string().nullable(),
  status: cardSubmissionStatusSchema,
  /** The contributor's own "where I spotted this" note. */
  note: z.string().nullable(),
  reason: cardSubmissionReasonSchema.nullable(),
  /** Free-text message from the admin, shown alongside the canned reason. */
  resolutionNote: z.string().nullable(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});

export const cardSubmissionListResponseSchema = z.object({
  items: z.array(cardSubmissionStatusResponseSchema),
  nextCursor: z.string().nullable(),
});

const submittedCardSchema = z.object({
  name: z.string(),
  types: z.array(z.string()),
  superTypes: z.array(z.string()),
  domains: z.array(z.string()),
  energy: z.number().nullable(),
  power: z.number().nullable(),
  might: z.number().nullable(),
  mightBonus: z.number().nullable(),
  tags: z.array(z.string()),
});

const submittedPrintingSchema = z.object({
  id: z.uuid(),
  shortCode: z.string(),
  publicCode: z.string().nullable(),
  setId: z.string().nullable(),
  setName: z.string().nullable(),
  rarity: z.string().nullable(),
  finish: z.string().nullable(),
  size: z.string().nullable(),
  language: z.string().nullable(),
  artVariant: z.string().nullable(),
  printedName: z.string().nullable(),
  printedYear: z.number().nullable(),
  artist: z.string().nullable(),
  isSigned: z.boolean().nullable(),
  isOvernumbered: z.boolean().nullable(),
  printedRulesText: z.string().nullable(),
  printedEffectText: z.string().nullable(),
  flavorText: z.string().nullable(),
  markerSlugs: z.array(z.string()),
  distributionChannelSlugs: z.array(z.string()),
  photo: z.enum(["upload", "link"]).nullable(),
  linkedFace: z.boolean(),
});

const pendingCardSubmissionResponseSchema = z.object({
  revision: z.number().int().nonnegative(),
  editable: z.boolean(),
  card: submittedCardSchema,
  printings: z.array(
    submittedPrintingSchema.extend({
      otherSide: submittedPrintingSchema.extend({ card: submittedCardSchema }).nullable(),
    }),
  ),
});

const pendingSubmissionRevisionSchema = z.object({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
});

const submittedPrintingPatchSchema = contributionPrintingSchema
  .omit({ external_id: true, image_url: true })
  .partial();

export const pendingSubmissionUpdateSchema = pendingSubmissionRevisionSchema.extend({
  note: z.string().trim().min(1).max(2000).nullable(),
  card: cardSubmissionCardSchema.partial().extend({ types: z.array(z.string().min(1)).optional() }),
  sides: z
    .array(
      z.object({
        id: z.uuid(),
        card: cardSubmissionCardSchema
          .partial()
          .extend({ types: z.array(z.string().min(1)).optional() })
          .optional(),
        printing: submittedPrintingPatchSchema.optional(),
        photo: z
          .object({
            url: submissionSideFieldsSchema.shape.image_url.unwrap().unwrap(),
            edit: submissionImageEditSchema.optional(),
          })
          .optional(),
      }),
    )
    .max(100),
});

export const cardSubmissionImageUploadResponseSchema = z.object({
  url: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const missingImagePrintingSchema = z.object({
  printingId: z.string(),
  side: z.union([z.literal(1), z.literal(2)]),
  cardSlug: z.string(),
  cardName: z.string(),
  setSlug: z.string(),
  setName: z.string(),
  shortCode: z.string(),
  publicCode: z.string(),
  finish: z.string(),
  language: z.string(),
  copies: z.number().int(),
});

export const missingImagesResponseSchema = z.object({ items: z.array(missingImagePrintingSchema) });

/** A rolling 24h allowance; `freesAt` is when the oldest use in the window expires, null when none. */
const dailyAllowanceSchema = z.object({
  used: z.number().int().min(0),
  limit: z.number().int().min(0),
  freesAt: z.iso.datetime().nullable(),
});

export const cardSubmissionSummaryResponseSchema = z.object({
  pending: z.number().int().min(0),
  accepted: z.number().int().min(0),
  submissions: dailyAllowanceSchema,
  photos: dailyAllowanceSchema.extend({
    bytesUsed: z.number().int().min(0),
    bytesLimit: z.number().int().min(0),
  }),
});

/** Always scoped to the session user, never a user id from the client; `uploadImage` reads its `File` from the multipart body. */
export const cardSubmissionsContract = {
  uploadImage: authedRoute
    .route({
      method: "POST",
      path: "/api/v1/card-submissions/images",
      tags: ["Card Submissions"],
    })
    .errors({
      PAYLOAD_TOO_LARGE: { message: "File exceeds 20 MB limit" },
      BAD_REQUEST: { message: "File is not an image" },
      TOO_MANY_REQUESTS: { message: "Daily upload limit reached" },
      SERVICE_UNAVAILABLE: { message: "Uploads are paused. Please try again later." },
    })
    .input(z.object({ file: z.instanceof(File) }))
    .output(cardSubmissionImageUploadResponseSchema),
  missingImages: authedRoute
    .route({
      method: "GET",
      path: "/api/v1/card-submissions/missing-images",
      tags: ["Card Submissions"],
    })
    .output(missingImagesResponseSchema),
  summary: authedRoute
    .route({
      method: "GET",
      path: "/api/v1/card-submissions/summary",
      tags: ["Card Submissions"],
    })
    .output(cardSubmissionSummaryResponseSchema),
  submit: authedRoute
    .route({ method: "POST", path: "/api/v1/card-submissions", tags: ["Card Submissions"] })
    .errors({
      TOO_MANY_REQUESTS: { message: "Daily submission limit reached" },
      BAD_REQUEST: { message: "Submission failed validation" },
    })
    .input(cardSubmissionSchema)
    .output(cardSubmissionResponseSchema),
  updatePending: authedRoute
    .route({ method: "PATCH", path: "/api/v1/card-submissions/{id}", tags: ["Card Submissions"] })
    .errors({ NOT_FOUND: {}, CONFLICT: {}, BAD_REQUEST: {} })
    .input(pendingSubmissionUpdateSchema)
    .output(cardSubmissionResponseSchema),
  withdrawPending: authedRoute
    .route({ method: "DELETE", path: "/api/v1/card-submissions/{id}", tags: ["Card Submissions"] })
    .errors({ NOT_FOUND: {}, CONFLICT: {} })
    .input(pendingSubmissionRevisionSchema)
    .output(cardSubmissionResponseSchema),
  pendingDetail: authedRoute
    .route({
      method: "GET",
      path: "/api/v1/card-submissions/{id}/pending",
      tags: ["Card Submissions"],
    })
    .errors({ NOT_FOUND: { message: "Pending card submission not found" } })
    .input(z.object({ id: z.uuid() }))
    .output(pendingCardSubmissionResponseSchema),
  list: authedRoute
    .route({ method: "GET", path: "/api/v1/card-submissions", tags: ["Card Submissions"] })
    .input(cardSubmissionsQuerySchema)
    .output(cardSubmissionListResponseSchema),
};

export type CardSubmissionsContract = typeof cardSubmissionsContract;
export type CardSubmissionInput = z.infer<typeof cardSubmissionSchema>;
export type SubmissionImageEdit = z.infer<typeof submissionImageEditSchema>;
export type SubmissionSide = z.infer<typeof submissionSideSchema>;
export type CardSubmissionImageUploadResponse = z.infer<
  typeof cardSubmissionImageUploadResponseSchema
>;
export type CardSubmissionKind = z.infer<typeof cardSubmissionKindSchema>;
export type CardSubmissionStatus = z.infer<typeof cardSubmissionStatusSchema>;
export type CardSubmissionReason = z.infer<typeof cardSubmissionReasonSchema>;
export type CardSubmissionStatusResponse = z.infer<typeof cardSubmissionStatusResponseSchema>;
export function pendingSubmissionPhotoUrl(id: string, sideId: string): string {
  return `/api/v1/card-submissions/${encodeURIComponent(id)}/pending-photo/${encodeURIComponent(sideId)}`;
}

export type PendingSubmissionRevision = z.infer<typeof pendingSubmissionRevisionSchema>;
export type PendingSubmissionUpdate = z.infer<typeof pendingSubmissionUpdateSchema>;
export type PendingCardSubmissionResponse = z.infer<typeof pendingCardSubmissionResponseSchema>;
export type CardSubmissionListResponse = z.infer<typeof cardSubmissionListResponseSchema>;
export type MissingImagePrinting = z.infer<typeof missingImagePrintingSchema>;
export type MissingImagesResponse = z.infer<typeof missingImagesResponseSchema>;
export type CardSubmissionSummaryResponse = z.infer<typeof cardSubmissionSummaryResponseSchema>;

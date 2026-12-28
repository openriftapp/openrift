import { oc } from "@orpc/contract";
import { z } from "zod";

import { authedRoute } from "./_base.js";
import { nameField } from "./fields.js";
import { storeOpeningHoursSchema } from "./stores.js";

const TAG = "Store management";

export const STORE_LINKS_MAX = 6;
export const STORE_DESCRIPTION_MAX = 1000;
export const STORE_HOURS_NOTE_MAX = 200;
export const STORE_CLAIM_MESSAGE_MAX = 1000;

const slugParam = z.object({ slug: z.string().min(1).max(100) });

export const httpsUrlSchema = z.url({ protocol: /^https$/u, hostname: z.regexes.domain }).max(500);

const websiteSchema = z.url({ protocol: /^https?$/u, hostname: z.regexes.domain }).max(500);

export const storeClaimStatusSchema = z.enum(["pending", "approved", "rejected"]);
export const storeClaimAnswerSchema = z.enum(["confirmed", "denied"]);

export const myStoresResponseSchema = z.object({
  stores: z.array(z.object({ slug: z.string(), name: z.string(), city: z.string().nullable() })),
  claims: z.array(
    z.object({
      id: z.string(),
      status: storeClaimStatusSchema,
      storeSlug: z.string().nullable(),
      storeName: z.string(),
      rejectNote: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

export const storeProfileInputSchema = z.object({
  description: z.string().trim().max(STORE_DESCRIPTION_MAX).nullable(),
  website: websiteSchema.nullable(),
  openingHours: storeOpeningHoursSchema.nullable(),
  hoursNote: z.string().trim().max(STORE_HOURS_NOTE_MAX).nullable(),
  links: z.array(httpsUrlSchema).max(STORE_LINKS_MAX),
});

export const storeEditResponseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  isOnPlatform: z.boolean(),
  organizationId: z.string(),
  /** The owner's other stores, which the same people manage. */
  otherStores: z.array(z.string()),
  listedWebsite: z.string().nullable(),
  logoUrl: z.string().nullable(),
  profile: storeProfileInputSchema,
  groups: z.array(z.object({ id: z.string(), name: z.string(), isConfirmed: z.boolean() })),
  availableGroups: z.array(z.object({ id: z.string(), name: z.string(), isOwned: z.boolean() })),
});

export const groupStorePagesResponseSchema = z.object({
  items: z.array(
    z.object({
      storeId: z.string(),
      storeSlug: z.string().nullable(),
      storeName: z.string(),
      isConfirmed: z.boolean(),
    }),
  ),
});

export const storeClaimConfirmationSchema = z.object({
  storeName: z.string(),
  claimantName: z.string().nullable(),
  message: z.string(),
  answer: storeClaimAnswerSchema.nullable(),
});

const claimErrors = {
  NOT_FOUND: { message: "Store not found" },
  CONFLICT: { message: "This store cannot be claimed right now" },
  FORBIDDEN: { message: "Confirm your email address first" },
  TOO_MANY_REQUESTS: { message: "You already have several claims waiting for review" },
};

const messageField = z.string().trim().min(1).max(STORE_CLAIM_MESSAGE_MAX);

const STORE_NOT_FOUND = { NOT_FOUND: { message: "Store not found" } };

export const storeManagementContract = {
  mine: authedRoute
    .route({ method: "GET", path: "/api/v1/my-stores", tags: [TAG] })
    .output(myStoresResponseSchema),

  claim: authedRoute
    .route({ method: "POST", path: "/api/v1/store-claims", tags: [TAG], successStatus: 204 })
    .errors(claimErrors)
    .input(z.object({ storeSlug: slugParam.shape.slug, message: messageField })),

  propose: authedRoute
    .route({ method: "POST", path: "/api/v1/store-claims/new", tags: [TAG], successStatus: 204 })
    .errors(claimErrors)
    .input(
      z.object({
        name: nameField(200),
        address: z.string().trim().min(1).max(500),
        country: z.string().regex(/^[A-Z]{2}$/u),
        website: websiteSchema.nullable(),
        message: messageField,
      }),
    ),

  withdraw: authedRoute
    .route({ method: "DELETE", path: "/api/v1/store-claims/{id}", tags: [TAG], successStatus: 204 })
    .errors({ NOT_FOUND: { message: "Claim not found" } })
    .input(z.object({ id: z.uuid() })),

  edit: authedRoute
    .route({ method: "GET", path: "/api/v1/stores/{slug}/profile", tags: [TAG] })
    .errors(STORE_NOT_FOUND)
    .input(slugParam)
    .output(storeEditResponseSchema),

  updateProfile: authedRoute
    .route({
      method: "PUT",
      path: "/api/v1/stores/{slug}/profile",
      tags: [TAG],
      successStatus: 204,
    })
    .errors(STORE_NOT_FOUND)
    .input(slugParam.extend(storeProfileInputSchema.shape)),

  uploadLogo: authedRoute
    .route({ method: "POST", path: "/api/v1/stores/{slug}/logo", tags: [TAG] })
    .errors({
      ...STORE_NOT_FOUND,
      PAYLOAD_TOO_LARGE: { message: "File exceeds 10 MB" },
      BAD_REQUEST: { message: "File is not an image" },
      TOO_MANY_REQUESTS: { message: "Daily upload limit reached" },
      SERVICE_UNAVAILABLE: { message: "Uploads are paused. Please try again later." },
    })
    .input(slugParam.extend({ file: z.instanceof(File) }))
    .output(z.object({ logoUrl: z.string() })),

  removeLogo: authedRoute
    .route({
      method: "DELETE",
      path: "/api/v1/stores/{slug}/logo",
      tags: [TAG],
      successStatus: 204,
    })
    .errors(STORE_NOT_FOUND)
    .input(slugParam),

  addGroup: authedRoute
    .route({
      method: "POST",
      path: "/api/v1/stores/{slug}/groups",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Store or group not found" } })
    .input(slugParam.extend({ groupId: z.uuid() })),

  removeGroup: authedRoute
    .route({
      method: "DELETE",
      path: "/api/v1/stores/{slug}/groups/{groupId}",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Store or group not found" } })
    .input(slugParam.extend({ groupId: z.uuid() })),

  joinGroup: authedRoute
    .route({
      method: "POST",
      path: "/api/v1/stores/{slug}/groups/{groupId}/join",
      tags: [TAG],
      successStatus: 202,
    })
    .errors({
      NOT_FOUND: { message: "Store or group not found" },
      CONFLICT: { message: "You are already a member of that group" },
    })
    .input(slugParam.extend({ groupId: z.uuid() })),

  groupPages: authedRoute
    .route({ method: "GET", path: "/api/v1/friend-groups/{slug}/store-pages", tags: [TAG] })
    .errors({ NOT_FOUND: { message: "Group not found" } })
    .input(slugParam)
    .output(groupStorePagesResponseSchema),

  confirmGroupPage: authedRoute
    .route({
      method: "POST",
      path: "/api/v1/friend-groups/{slug}/store-pages/{storeId}",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Group or store not found" } })
    .input(slugParam.extend({ storeId: z.uuid() })),

  removeGroupPage: authedRoute
    .route({
      method: "DELETE",
      path: "/api/v1/friend-groups/{slug}/store-pages/{storeId}",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Group or store not found" } })
    .input(slugParam.extend({ storeId: z.uuid() })),
};

const tokenParam = z.object({ token: z.string().min(20).max(100) });
const CONFIRMATION_PATH = "/api/v1/store-claim-confirmations/{token}";
const LINK_NOT_FOUND = { NOT_FOUND: { message: "This link is no longer valid" } };

/** Opened from the email to the store, by someone who may have no account. */
export const storeClaimConfirmationContract = {
  show: oc
    .route({ method: "GET", path: CONFIRMATION_PATH, tags: [TAG] })
    .meta({ auth: "public" })
    .errors(LINK_NOT_FOUND)
    .input(tokenParam)
    .output(storeClaimConfirmationSchema),

  /** A POST, so that a mail scanner opening the link answers nothing. */
  answer: oc
    .route({ method: "POST", path: CONFIRMATION_PATH, tags: [TAG], successStatus: 204 })
    .meta({ auth: "public" })
    .errors(LINK_NOT_FOUND)
    .input(tokenParam.extend({ answer: storeClaimAnswerSchema })),
};

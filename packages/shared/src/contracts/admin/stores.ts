import { z } from "zod";

import { authedRoute } from "../_base.js";
import { storeClaimAnswerSchema } from "../store-management.js";

const TAG = "Admin - Stores";
const claimIdParam = z.object({ id: z.uuid() });
const CLAIM_NOT_FOUND = { NOT_FOUND: { message: "Claim not found" } };

export const adminStoreClaimSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  message: z.string(),
  claimant: z.object({ id: z.string(), name: z.string().nullable(), email: z.string() }),
  store: z
    .object({
      slug: z.string(),
      name: z.string(),
      address: z.string().nullable(),
      website: z.string().nullable(),
      isClaimed: z.boolean(),
      emails: z.array(z.string()),
      phones: z.array(z.string()),
    })
    .nullable(),
  proposed: z
    .object({
      name: z.string(),
      address: z.string().nullable(),
      country: z.string().nullable(),
      website: z.string().nullable(),
    })
    .nullable(),
  confirmation: z
    .object({
      email: z.string(),
      sentAt: z.string(),
      answer: storeClaimAnswerSchema.nullable(),
      answeredAt: z.string().nullable(),
    })
    .nullable(),
});

export const adminStoreClaimsResponseSchema = z.object({
  items: z.array(adminStoreClaimSchema),
  managed: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      city: z.string().nullable(),
      organizationName: z.string(),
    }),
  ),
});

/** Organizers can be private individuals, who may ask for their page or address to go. */
export const adminStoresContract = {
  claims: authedRoute
    .route({ method: "GET", path: "/api/admin/v1/store-claims", tags: [TAG] })
    .output(adminStoreClaimsResponseSchema),

  sendConfirmation: authedRoute
    .route({
      method: "POST",
      path: "/api/admin/v1/store-claims/{id}/confirmation",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      ...CLAIM_NOT_FOUND,
      SERVICE_UNAVAILABLE: { message: "The email could not be sent" },
    })
    .input(claimIdParam.extend({ email: z.email().max(254) })),

  approve: authedRoute
    .route({
      method: "POST",
      path: "/api/admin/v1/store-claims/{id}/approve",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      ...CLAIM_NOT_FOUND,
      CONFLICT: { message: "Someone else already manages this store" },
    })
    .input(claimIdParam),

  reject: authedRoute
    .route({
      method: "POST",
      path: "/api/admin/v1/store-claims/{id}/reject",
      tags: [TAG],
      successStatus: 204,
    })
    .errors(CLAIM_NOT_FOUND)
    .input(claimIdParam.extend({ note: z.string().trim().max(1000).nullable() })),

  removeOwner: authedRoute
    .route({
      method: "DELETE",
      path: "/api/admin/v1/stores/{slug}/owner",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Store not found" } })
    .input(z.object({ slug: z.string().min(1).max(100) })),

  updateVisibility: authedRoute
    .route({
      method: "PATCH",
      path: "/api/admin/v1/stores/{slug}",
      tags: [TAG],
      successStatus: 204,
    })
    .input(
      z.object({
        slug: z.string().min(1).max(100),
        isHidden: z.boolean().optional(),
        isAddressHidden: z.boolean().optional(),
      }),
    )
    .errors({ NOT_FOUND: { message: "Store not found" } }),
};

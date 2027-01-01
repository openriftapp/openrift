import { z } from "zod";

import { authedRoute } from "../_base.js";
import { storeUsageActionSchema } from "../store-demand.js";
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

export const storeSourceSchema = z.enum(["playriftbound", "uvsgames", "playloltcg"]);

const adminStoreBriefSchema = z.object({
  slug: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  country: z.string().nullable(),
  sources: z.array(storeSourceSchema),
  isManaged: z.boolean(),
  isHidden: z.boolean(),
  isAddressHidden: z.boolean(),
});

export const adminStoreFilterSchema = z.enum(["all", "hidden", "manual", "managed"]);

export const adminStoreListResponseSchema = z.object({ items: z.array(adminStoreBriefSchema) });

export const adminStoreDuplicatesResponseSchema = z.object({
  items: z.array(
    z.object({
      a: adminStoreBriefSchema,
      b: adminStoreBriefSchema,
      /** Null when one of the two has no coordinates. */
      meters: z.number().int().nullable(),
    }),
  ),
});

export const adminStoreFactsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  address: z.string().trim().max(500).nullable(),
  city: z.string().trim().max(200).nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .nullable(),
  website: z
    .url({ protocol: /^https?$/u, hostname: z.regexes.domain })
    .max(500)
    .nullable(),
  position: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .nullable(),
});

/** Looser than what an admin may enter: a platform's website can be any address. */
const importedFactsSchema = adminStoreFactsSchema.extend({
  name: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  website: z.string().nullable(),
});

export const adminStoreDetailResponseSchema = adminStoreBriefSchema.extend({
  facts: importedFactsSchema,
  organizationName: z.string().nullable(),
  /** Null while nobody manages the store. */
  storePro: z
    .object({
      status: z.enum(["not-started", "trial", "paid", "free"]),
      lastDay: z.string().nullable(),
      paidUntil: z.string().nullable(),
    })
    .nullable(),
  /** The last 30 days. */
  usage: z.array(
    z.object({
      action: storeUsageActionSchema,
      days: z.number().int(),
      count: z.number().int(),
    }),
  ),
  records: z.array(
    z.object({
      source: storeSourceSchema,
      sourceId: z.string(),
      name: z.string(),
      address: z.string().nullable(),
      website: z.string().nullable(),
      email: z.string().nullable(),
    }),
  ),
});

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const slugResult = z.object({ slug: z.string() });
const STORE_NOT_FOUND = { NOT_FOUND: { message: "Store not found" } };

/** Organizers can be private individuals, who may ask for their page or address to go. */
export const adminStoresContract = {
  list: authedRoute
    .route({ method: "GET", path: "/api/admin/v1/stores", tags: [TAG] })
    .input(z.object({ q: z.string().trim().max(500).optional(), filter: adminStoreFilterSchema }))
    .output(adminStoreListResponseSchema),

  duplicates: authedRoute
    .route({ method: "GET", path: "/api/admin/v1/store-duplicates", tags: [TAG] })
    .output(adminStoreDuplicatesResponseSchema),

  detail: authedRoute
    .route({ method: "GET", path: "/api/admin/v1/stores/{slug}", tags: [TAG] })
    .errors(STORE_NOT_FOUND)
    .input(slugParam)
    .output(adminStoreDetailResponseSchema),

  create: authedRoute
    .route({ method: "POST", path: "/api/admin/v1/stores", tags: [TAG], successStatus: 201 })
    .input(adminStoreFactsSchema)
    .output(slugResult),

  /** Only for a store that no platform lists: the next sync overwrites the others. */
  updateFacts: authedRoute
    .route({
      method: "PUT",
      path: "/api/admin/v1/stores/{slug}/facts",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      ...STORE_NOT_FOUND,
      CONFLICT: { message: "This store takes its facts from an event platform" },
    })
    .input(slugParam.extend(adminStoreFactsSchema.shape)),

  /** Answers with the store that is left: `intoSlug`, unless only the other one has an owner. */
  merge: authedRoute
    .route({ method: "POST", path: "/api/admin/v1/stores/{slug}/merge", tags: [TAG] })
    .errors({
      ...STORE_NOT_FOUND,
      BAD_REQUEST: { message: "A store cannot be merged into itself" },
      CONFLICT: { message: "Both stores have an owner" },
    })
    .input(slugParam.extend({ intoSlug: slugParam.shape.slug }))
    .output(slugResult),

  /** Gives one platform record a store of its own, for good. */
  split: authedRoute
    .route({ method: "POST", path: "/api/admin/v1/stores/{slug}/split", tags: [TAG] })
    .errors({
      ...STORE_NOT_FOUND,
      CONFLICT: { message: "A store keeps at least one record" },
    })
    .input(slugParam.extend({ source: storeSourceSchema, sourceId: z.string().min(1).max(100) }))
    .output(slugResult),

  /** Matching never brings the two together again. */
  markDifferent: authedRoute
    .route({
      method: "POST",
      path: "/api/admin/v1/stores/{slug}/different",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({
      ...STORE_NOT_FOUND,
      BAD_REQUEST: { message: "Name two stores" },
    })
    .input(slugParam.extend({ otherSlug: slugParam.shape.slug })),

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

  setProPaidUntil: authedRoute
    .route({
      method: "PUT",
      path: "/api/admin/v1/stores/{slug}/store-pro",
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ NOT_FOUND: { message: "Nobody manages this store" } })
    .input(slugParam.extend({ paidUntil: z.iso.date().nullable() })),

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

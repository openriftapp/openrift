import { z } from "zod";

import { authedRoute } from "./_base.js";

const TAG = "Stores";
const BASE = "/api/v1/stores/{slug}/demand";

/** Owns the `store_usage.action` vocabulary. */
export const storeUsageActionSchema = z.enum([
  "demand-open",
  "demand-export",
  "demand-offerers",
  "demand-sell",
  "demand-buy",
]);

const countsSchema = z.object({
  players: z.number().int().positive(),
  copies: z.number().int().positive(),
});

export const storeDemandCardSchema = countsSchema.extend({
  cardId: z.string(),
  /** When a player last put the card on a list; null for cards that only a list rule adds. */
  addedAt: z.string().nullable(),
  isNew: z.boolean(),
  versions: z.array(
    countsSchema.extend({
      /** Null for a wish that names no printing. */
      printingId: z.string().nullable(),
      /** Without a printing, but only some versions of the card will do. */
      isLimited: z.boolean(),
    }),
  ),
});

export const storeDemandResponseSchema = z.object({
  storeName: z.string(),
  /** False without Store Pro; the lists are empty then. */
  isIncluded: z.boolean(),
  groupCount: z.number().int().nonnegative(),
  /** Groups whose lists do not count yet, with the first day they do. */
  upcoming: z.array(z.object({ name: z.string(), from: z.string() })),
  wanted: z.array(storeDemandCardSchema),
  offered: z.array(storeDemandCardSchema),
});

export const storeDemandOfferersResponseSchema = z.object({
  items: z.array(
    z.object({
      userId: z.string(),
      name: z.string().nullable(),
      copies: z.number().int().positive(),
      /** Names of the tradelists that hold the card. */
      lists: z.array(z.string()),
    }),
  ),
});

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const NOT_FOUND = { NOT_FOUND: { message: "Store not found" } };
const NOT_INCLUDED = { FORBIDDEN: { message: "This is part of Store Pro" } };

/** What the members of a store's groups look for and offer. Only for the store's own people. */
export const storeDemandContract = {
  get: authedRoute
    .route({ method: "GET", path: BASE, tags: [TAG] })
    .errors(NOT_FOUND)
    .input(slugParam)
    .output(storeDemandResponseSchema),

  offerers: authedRoute
    .route({ method: "GET", path: `${BASE}/offerers/{cardId}`, tags: [TAG] })
    .errors({ ...NOT_FOUND, ...NOT_INCLUDED })
    .input(slugParam.extend({ cardId: z.uuid() }))
    .output(storeDemandOfferersResponseSchema),

  /** Counts that the store used the view, without saying who did. */
  recordUsage: authedRoute
    .route({ method: "POST", path: `${BASE}/usage`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(slugParam.extend({ action: storeUsageActionSchema })),
};

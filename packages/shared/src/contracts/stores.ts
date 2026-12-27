import { oc } from "@orpc/contract";
import { z } from "zod";

const TAG = "Stores";
const BASE = "/api/v1/stores";

const slugSchema = z.string().min(1).max(100);

export const STORE_PAST_EVENTS_PAGE_SIZE = 10;

export const storeResponseSchema = z.object({
  slug: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  website: z.string().nullable(),
});

export const storeUpcomingEventSchema = z.object({
  name: z.string(),
  /** `YYYY-MM-DDTHH:mm` on the store's clock; the day alone when its time zone is unknown. */
  startsAtLocal: z.string(),
  eventFormat: z.string().nullable(),
  entryFee: z.object({ amount: z.number(), currency: z.string() }).nullable(),
  registeredCount: z.number().int().nullable(),
  capacity: z.number().int().nullable(),
  url: z.string(),
});

export const storePastEventSchema = z.object({
  slug: z.string(),
  name: z.string(),
  eventDate: z.string(),
  format: z.string(),
  playerCount: z.number().int().nullable(),
});

export const storePastEventsResponseSchema = z.object({
  items: z.array(storePastEventSchema),
  total: z.number().int(),
});

export const storeDetailResponseSchema = z.object({
  store: storeResponseSchema,
  upcoming: z.array(storeUpcomingEventSchema),
  past: storePastEventsResponseSchema,
});

export const storesContract = {
  /** A store that was merged answers under its old slug too, with the current one in `store.slug`. */
  store: oc
    .route({ method: "GET", path: `${BASE}/{slug}`, tags: [TAG] })
    .meta({ auth: "public", cache: "medium", etag: true })
    .input(z.object({ slug: slugSchema }))
    .errors({ NOT_FOUND: { message: "Store not found" } })
    .output(storeDetailResponseSchema),

  pastEvents: oc
    .route({ method: "GET", path: `${BASE}/{slug}/past-events`, tags: [TAG] })
    .meta({ auth: "public", cache: "medium", etag: true })
    .input(z.object({ slug: slugSchema, page: z.coerce.number().int().min(1).max(1000) }))
    .errors({ NOT_FOUND: { message: "Store not found" } })
    .output(storePastEventsResponseSchema),
};

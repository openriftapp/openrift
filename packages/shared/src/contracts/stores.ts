import { oc } from "@orpc/contract";
import { z } from "zod";

const TAG = "Stores";
const BASE = "/api/v1/stores";

const slugSchema = z.string().min(1).max(100);

/** `HH:mm`; a slot that ends at or before its start runs past midnight. */
const clockTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);

export const storeHoursSlotSchema = z.object({ from: clockTimeSchema, to: clockTimeSchema });

/** Monday first. A day without a slot is closed. */
export const storeOpeningHoursSchema = z.array(z.array(storeHoursSlotSchema).max(2)).length(7);

export type StoreHoursSlot = z.infer<typeof storeHoursSlotSchema>;
export type StoreOpeningHours = z.infer<typeof storeOpeningHoursSchema>;

export const storeProfileResponseSchema = z.object({
  description: z.string().nullable(),
  logoUrl: z.string().nullable(),
  openingHours: storeOpeningHoursSchema.nullable(),
  hoursNote: z.string().nullable(),
  links: z.array(z.string()),
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      memberCount: z.number().int(),
      isOpen: z.boolean(),
    }),
  ),
});

export const storeSearchResultSchema = z.object({
  slug: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  country: z.string().nullable(),
  /** Null when unknown or when the store keeps its address back. */
  position: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
  distanceKm: z.number().nullable(),
  nextEvent: z.object({ name: z.string(), startsAtLocal: z.string() }).nullable(),
});

export const storeSearchResponseSchema = z.object({ items: z.array(storeSearchResultSchema) });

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
  /** Null while nobody manages the page. */
  profile: storeProfileResponseSchema.nullable(),
  upcoming: z.array(storeUpcomingEventSchema),
  past: storePastEventsResponseSchema,
});

export const storesContract = {
  search: oc
    .route({ method: "GET", path: BASE, tags: [TAG] })
    .meta({ auth: "public", cache: "medium", etag: true })
    .input(z.object({ q: z.string().trim().min(2).max(80) }))
    .output(storeSearchResponseSchema),

  /** A POST, so that a visitor's position stays out of URLs and with them out of logs. */
  nearby: oc
    .route({ method: "POST", path: `${BASE}/nearby`, tags: [TAG] })
    .meta({ auth: "public" })
    .input(
      z.object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      }),
    )
    .output(storeSearchResponseSchema),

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

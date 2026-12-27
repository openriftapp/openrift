import type { z } from "zod";

import type {
  storeDetailResponseSchema,
  storePastEventSchema,
  storePastEventsResponseSchema,
  storeResponseSchema,
  storeUpcomingEventSchema,
} from "../../contracts/stores.js";

export type StoreResponse = z.infer<typeof storeResponseSchema>;

export type StoreUpcomingEvent = z.infer<typeof storeUpcomingEventSchema>;

export type StorePastEvent = z.infer<typeof storePastEventSchema>;

export type StorePastEventsResponse = z.infer<typeof storePastEventsResponseSchema>;

export type StoreDetailResponse = z.infer<typeof storeDetailResponseSchema>;

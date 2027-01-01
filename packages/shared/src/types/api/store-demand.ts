import type { z } from "zod";

import type {
  storeDemandCardSchema,
  storeDemandOfferersResponseSchema,
  storeDemandResponseSchema,
  storeUsageActionSchema,
} from "../../contracts/store-demand.js";

export type StoreUsageAction = z.infer<typeof storeUsageActionSchema>;

export type StoreDemandCard = z.infer<typeof storeDemandCardSchema>;

export type StoreDemandResponse = z.infer<typeof storeDemandResponseSchema>;

export type StoreDemandOfferersResponse = z.infer<typeof storeDemandOfferersResponseSchema>;

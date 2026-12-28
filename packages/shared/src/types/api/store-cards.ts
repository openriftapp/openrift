import type { z } from "zod";

import type {
  storeBuyingSchema,
  storeCardsResponseSchema,
  storeCurrencySchema,
  storeSellingSchema,
} from "../../contracts/store-cards.js";

export type StoreCurrency = z.infer<typeof storeCurrencySchema>;

export type StoreSelling = z.infer<typeof storeSellingSchema>;

export type StoreBuying = z.infer<typeof storeBuyingSchema>;

export type StoreCardsResponse = z.infer<typeof storeCardsResponseSchema>;

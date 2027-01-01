import type { z } from "zod";

import type {
  storeBuyingSchema,
  storeCardListsResponseSchema,
  storeCardsResponseSchema,
  storeCurrencySchema,
  storeListVisibilitySchema,
  storeOnListsSchema,
  storeSellingSchema,
} from "../../contracts/store-cards.js";

export type StoreCurrency = z.infer<typeof storeCurrencySchema>;

export type StoreSelling = z.infer<typeof storeSellingSchema>;

export type StoreBuying = z.infer<typeof storeBuyingSchema>;

export type StoreCardsResponse = z.infer<typeof storeCardsResponseSchema>;

export type StoreListVisibility = z.infer<typeof storeListVisibilitySchema>;

export type StoreCardListsResponse = z.infer<typeof storeCardListsResponseSchema>;

export type StoreOnLists = z.infer<typeof storeOnListsSchema>;

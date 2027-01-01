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
import type {
  storeApiKeySchema,
  storeListSkipReasonSchema,
  storeListSyncResultSchema,
  storeListsResponseSchema,
} from "../../contracts/store-list-api.js";

export type StoreCurrency = z.infer<typeof storeCurrencySchema>;

export type StoreSelling = z.infer<typeof storeSellingSchema>;

export type StoreBuying = z.infer<typeof storeBuyingSchema>;

export type StoreCardsResponse = z.infer<typeof storeCardsResponseSchema>;

export type StoreListVisibility = z.infer<typeof storeListVisibilitySchema>;

export type StoreCardListsResponse = z.infer<typeof storeCardListsResponseSchema>;

export type StoreOnLists = z.infer<typeof storeOnListsSchema>;

export type StoreListsResponse = z.infer<typeof storeListsResponseSchema>;

export type StoreListSyncResult = z.infer<typeof storeListSyncResultSchema>;

export type StoreListSkipReason = z.infer<typeof storeListSkipReasonSchema>;

export type StoreApiKey = z.infer<typeof storeApiKeySchema>;

import type { z } from "zod";

import type {
  adminStoreDetailResponseSchema,
  adminStoreDuplicatesResponseSchema,
  adminStoreFactsSchema,
  adminStoreFilterSchema,
  adminStoreListResponseSchema,
  storeSourceSchema,
} from "../../contracts/admin/stores.js";

export type StoreSource = z.infer<typeof storeSourceSchema>;

export type AdminStoreFacts = z.infer<typeof adminStoreFactsSchema>;

export type AdminStoreFilter = z.infer<typeof adminStoreFilterSchema>;

export type AdminStoreListResponse = z.infer<typeof adminStoreListResponseSchema>;

export type AdminStoreBrief = AdminStoreListResponse["items"][number];

export type AdminStoreDuplicatesResponse = z.infer<typeof adminStoreDuplicatesResponseSchema>;

export type AdminStoreDetailResponse = z.infer<typeof adminStoreDetailResponseSchema>;

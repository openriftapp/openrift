import type { z } from "zod";

import type {
  adminStoreClaimSchema,
  adminStoreClaimsResponseSchema,
} from "../../contracts/admin/stores.js";
import type {
  groupStorePagesResponseSchema,
  myStoresResponseSchema,
  storeClaimConfirmationSchema,
  storeEditResponseSchema,
  storeProfileInputSchema,
} from "../../contracts/store-management.js";

export type MyStoresResponse = z.infer<typeof myStoresResponseSchema>;

export type StoreProfileInput = z.infer<typeof storeProfileInputSchema>;

export type StoreEditResponse = z.infer<typeof storeEditResponseSchema>;

export type GroupStorePagesResponse = z.infer<typeof groupStorePagesResponseSchema>;

export type StoreClaimConfirmation = z.infer<typeof storeClaimConfirmationSchema>;

export type AdminStoreClaim = z.infer<typeof adminStoreClaimSchema>;

export type AdminStoreClaimsResponse = z.infer<typeof adminStoreClaimsResponseSchema>;

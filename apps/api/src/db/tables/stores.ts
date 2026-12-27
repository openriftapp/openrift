import type { Generated } from "kysely";

import type { CreatedAt, UpdatedAt } from "./columns.js";

export interface StoresTable {
  id: Generated<string>;
  slug: string;
  name: string;
  address: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  website: string | null;
  isHidden: Generated<boolean>;
  isAddressHidden: Generated<boolean>;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

export interface StoreSlugRedirectsTable {
  slug: string;
  storeId: string;
  createdAt: CreatedAt;
}

/** An event cited from several platforms has a row for each citation with a store. */
export interface MetaEventStoresView {
  metaEventId: string;
  storeId: string;
}

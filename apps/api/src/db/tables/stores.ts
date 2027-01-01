import type { StoreOpeningHours } from "@openrift/shared/contracts/stores";
import type { StoreListVisibility } from "@openrift/shared/types/api/store-cards";
import type { StoreUsageAction } from "@openrift/shared/types/api/store-demand";
import type { ColumnType, Generated } from "kysely";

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
  orgId: string | null;
  /** When the present owner took the store over. */
  managedSince: Date | null;
  /** Last paid day of Store Pro, `YYYY-MM-DD`. */
  proPaidUntil: string | null;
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

/** Two stores an admin declared different; `firstStoreId` is the smaller id. */
export interface StoreDistinctionsTable {
  firstStoreId: string;
  secondStoreId: string;
  createdByUserId: string | null;
  createdAt: CreatedAt;
}

export interface StoreProfilesTable {
  storeId: string;
  description: string | null;
  website: string | null;
  logoUrl: string | null;
  openingHours: StoreOpeningHours | null;
  hoursNote: string | null;
  links: ColumnType<string[], string[] | undefined, string[]>;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

export interface StoreClaimsTable {
  id: Generated<string>;
  userId: string;
  storeId: string | null;
  proposedName: string | null;
  proposedAddress: string | null;
  /** ISO 3166-1 alpha-2 */
  proposedCountry: string | null;
  proposedWebsite: string | null;
  message: string;
  status: Generated<"pending" | "approved" | "rejected">;
  confirmationToken: string | null;
  confirmationEmail: string | null;
  confirmationSentAt: Date | null;
  storeAnswer: "confirmed" | "denied" | null;
  answeredAt: Date | null;
  rejectNote: string | null;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
  createdAt: CreatedAt;
  updatedAt: UpdatedAt;
}

/** The account a store buys and sells with. Nobody can sign in to it. */
export interface StoreAccountsTable {
  storeId: string;
  userId: string;
  stockCollectionId: string;
  sellListId: string;
  buyCardListId: string;
  buyPrintingListId: string;
  sellingVisibility: Generated<StoreListVisibility>;
  buyingVisibility: Generated<StoreListVisibility>;
  createdAt: CreatedAt;
}

/** What a member of a store's groups chose about that store. No row means the defaults. */
export interface StoreMemberChoicesTable {
  userId: string;
  storeId: string;
  isShowingOnLists: Generated<boolean>;
  isGettingStockEmails: Generated<boolean>;
}

/** How often a store's team used a paid feature on one day. */
export interface StoreUsageTable {
  storeId: string;
  /** `YYYY-MM-DD` */
  day: string;
  action: StoreUsageAction;
  count: Generated<number>;
}

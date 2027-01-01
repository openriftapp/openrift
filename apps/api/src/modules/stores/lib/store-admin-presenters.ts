import type { StorePro } from "@openrift/shared/store-pro";
import type {
  AdminStoreBrief,
  AdminStoreDetailResponse,
  AdminStoreFacts,
} from "@openrift/shared/types/api/admin-store";

import type { AdminStoreRow } from "../repositories/store-admin.js";
import type { StorePageRow } from "../repositories/store-pages.js";
import type { StoreFacts, StoreSourceRow } from "../repositories/stores.js";

export function toAdminStoreBrief(row: AdminStoreRow): AdminStoreBrief {
  return {
    slug: row.slug,
    name: row.name,
    address: row.address,
    country: row.country,
    sources: row.sources,
    isManaged: row.isManaged,
    isHidden: row.isHidden,
    isAddressHidden: row.isAddressHidden,
  };
}

export function toAdminStoreDetail(
  brief: AdminStoreRow,
  store: StorePageRow,
  records: readonly StoreSourceRow[],
  organizationName: string | null,
  storePro: StorePro | null,
  usage: AdminStoreDetailResponse["usage"],
): AdminStoreDetailResponse {
  const { latitude, longitude } = store;
  return {
    ...toAdminStoreBrief(brief),
    facts: {
      name: store.name,
      address: store.address,
      city: store.city,
      country: store.country,
      website: store.website,
      position: latitude === null || longitude === null ? null : { latitude, longitude },
    },
    organizationName,
    storePro: storePro && { ...storePro, paidUntil: store.proPaidUntil },
    usage,
    records: records.map(({ source, sourceId, name, address, website, email }) => ({
      source,
      sourceId,
      name,
      address,
      website,
      email,
    })),
  };
}

export function fromAdminFacts({ position, ...facts }: AdminStoreFacts): StoreFacts {
  return {
    ...facts,
    address: facts.address || null,
    city: facts.city || null,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
  };
}

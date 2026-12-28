import {
  playriftboundEventUrl,
  playriftboundFormatLabel,
} from "@openrift/shared/playriftbound-links";
import type {
  FriendGroupShopEventResponse,
  FriendGroupShopResponse,
  FriendGroupShopSearchResult,
} from "@openrift/shared/types/api/friend-group";
import { uvsgamesEventUrl } from "@openrift/shared/uvsgames-links";

import { isoOrNull } from "../../../lib/iso-date.js";
import type {
  GroupShopRow,
  ShopEventRow,
  ShopEventSource,
  ShopSearchRow,
} from "../repositories/friend-group-shops.js";

export function shopEventUrl(source: ShopEventSource, externalId: string): string {
  return source === "playriftbound"
    ? playriftboundEventUrl(externalId)
    : uvsgamesEventUrl(externalId);
}

/** uvsgames publishes a format name; playriftbound an enum value, read here as its label. */
export function shopEventFormat(
  source: ShopEventSource,
  eventFormat: string | null,
): string | null {
  return source === "playriftbound" ? playriftboundFormatLabel(eventFormat) : eventFormat;
}

export function presentGroupShop(row: GroupShopRow): FriendGroupShopResponse {
  return {
    storeId: row.storeId,
    storeSlug: row.storeSlug,
    name: row.name,
    isManaged: row.isManaged,
    location: row.location,
    upcomingCount: row.upcomingCount,
    nextEventAt: isoOrNull(row.nextEventAt),
  };
}

export function presentShopSearchResult(
  row: ShopSearchRow,
  linkedStoreIds: ReadonlySet<string>,
): FriendGroupShopSearchResult {
  return {
    storeId: row.storeId,
    name: row.name,
    location: row.location,
    upcomingCount: row.upcomingCount,
    linked: linkedStoreIds.has(row.storeId),
  };
}

export function presentShopEvent(row: ShopEventRow): FriendGroupShopEventResponse {
  return {
    externalId: row.externalId,
    name: row.name,
    startAt: row.startAt.toISOString(),
    storeId: row.storeId,
    storeName: row.storeName,
    eventFormat: shopEventFormat(row.source, row.eventFormat),
    url: shopEventUrl(row.source, row.externalId),
  };
}

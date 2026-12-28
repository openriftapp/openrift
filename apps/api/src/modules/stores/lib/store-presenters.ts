import { formatDay } from "@openrift/shared/format-date";
import type {
  StorePastEvent,
  StoreProfile,
  StoreResponse,
  StoreSearchResult,
  StoreUpcomingEvent,
} from "@openrift/shared/types/api/store";

import { shopEventFormat, shopEventUrl } from "../../groups/lib/friend-group-shop-presenters.js";
import type { StoreGroupRow } from "../repositories/store-groups.js";
import type {
  StoreListedEventRow,
  StorePageRow,
  StorePastEventRow,
  StoreSearchRow,
} from "../repositories/store-pages.js";
import type { StoreProfileRow } from "../repositories/store-profiles.js";
import { localStart, storeTimeZone } from "./store-clock.js";

/** Listed in whole units; every other currency is listed in hundredths. */
const WHOLE_CURRENCIES: ReadonlySet<string> = new Set(["CLP", "COP", "ISK", "KRW", "PYG", "VND"]);

/** Stores list these in differing units, so no amount can be read from the number. */
const UNREADABLE_CURRENCIES: ReadonlySet<string> = new Set(["IDR", "JPY"]);

const CURRENCY_CODE = /^[A-Z]{3}$/u;

function entryFee(minor: number | null, currency: string | null): StoreUpcomingEvent["entryFee"] {
  if (
    minor === null ||
    minor === 0 ||
    currency === null ||
    !CURRENCY_CODE.test(currency) ||
    UNREADABLE_CURRENCIES.has(currency)
  ) {
    return null;
  }
  return { amount: WHOLE_CURRENCIES.has(currency) ? minor : minor / 100, currency };
}

export function toStore(row: StorePageRow): StoreResponse {
  return {
    slug: row.slug,
    name: row.name,
    address: row.isHidden || row.isAddressHidden ? null : row.address,
    city: row.city,
    country: row.country,
    website: row.website,
  };
}

export function toStoreProfile(
  row: StoreProfileRow | undefined,
  groups: readonly StoreGroupRow[],
): StoreProfile {
  return {
    description: row?.description ?? null,
    logoUrl: row?.logoUrl ?? null,
    openingHours: row?.openingHours ?? null,
    hoursNote: row?.hoursNote ?? null,
    links: row?.links ?? [],
    groups: groups.map(({ id, name, memberCount, isOpen }) => ({ id, name, memberCount, isOpen })),
  };
}

export function toSearchResult(row: StoreSearchRow): StoreSearchResult {
  const { latitude, longitude, distanceKm } = row;
  const isPlaced = latitude !== null && longitude !== null && !row.isAddressHidden;
  return {
    slug: row.slug,
    name: row.name,
    address: row.address,
    country: row.country,
    position: isPlaced ? { latitude, longitude } : null,
    distanceKm: distanceKm === null ? null : Math.round(distanceKm * 10) / 10,
    nextEvent:
      row.eventName === null || row.eventStartAt === null
        ? null
        : {
            name: row.eventName,
            startsAtLocal: localStart(row.eventStartAt, storeTimeZone(latitude, longitude)),
          },
  };
}

export function toUpcomingEvent(
  row: StoreListedEventRow,
  timeZone: string | null,
): StoreUpcomingEvent {
  return {
    name: row.name,
    startsAtLocal: localStart(row.startAt, timeZone),
    eventFormat: shopEventFormat(row.source, row.eventFormat),
    entryFee: entryFee(row.entryFeeMinor, row.entryFeeCurrency),
    registeredCount: row.registeredCount,
    capacity: row.capacity,
    url: shopEventUrl(row.source, row.externalId),
  };
}

export function toPastEvent(row: StorePastEventRow): StorePastEvent {
  return { ...row, eventDate: formatDay(row.eventDate) };
}

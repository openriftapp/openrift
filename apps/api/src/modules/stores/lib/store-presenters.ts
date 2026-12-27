import { formatDay } from "@openrift/shared/format-date";
import type {
  StorePastEvent,
  StoreResponse,
  StoreUpcomingEvent,
} from "@openrift/shared/types/api/store";

import { shopEventFormat, shopEventUrl } from "../../groups/lib/friend-group-shop-presenters.js";
import type {
  StoreListedEventRow,
  StorePageRow,
  StorePastEventRow,
} from "../repositories/store-pages.js";
import { localStart } from "./store-clock.js";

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

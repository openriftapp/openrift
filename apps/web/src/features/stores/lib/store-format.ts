import { formatShortDay, formatWeekdayUtc } from "@openrift/shared/format-date";
import type { StoreSearchResult, StoreUpcomingEvent } from "@openrift/shared/types/api/store";

import { DATE_WORDS } from "@/lib/date-words";
import { formatCount, formatFee } from "@/lib/format";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";

export function storeCalendarUrl(siteUrl: string, slug: string): string {
  return `${siteUrl}/api/v1/stores/${slug}.ics`;
}

export function mapSearchUrl(name: string, address: string): string {
  const query = encodeURIComponent(`${name}, ${address.replaceAll(/\s+/gu, " ")}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** The calendar day of {@link StoreUpcomingEvent.startsAtLocal}. */
export function startDay(startsAtLocal: string): string {
  return startsAtLocal.slice(0, 10);
}

const MILES_PER_KM = 0.621371;

/** Reads the browser's region, so only for text that renders after a visitor's action. */
export function formatDistance(km: number): string {
  const isImperial = /-(?:US|GB|LR|MM)$/u.test(navigator.language);
  const value = isImperial ? km * MILES_PER_KM : km;
  return new Intl.NumberFormat(getLocale(), {
    style: "unit",
    unit: isImperial ? "mile" : "kilometer",
    maximumFractionDigits: value < 10 ? 1 : 0,
  }).format(value);
}

export function nextEventLine(event: NonNullable<StoreSearchResult["nextEvent"]>): string {
  const time = event.startsAtLocal.slice(11);
  return [
    formatShortDay(startDay(event.startsAtLocal), DATE_WORDS),
    ...(time === "" ? [] : [time]),
    event.name,
  ].join(" · ");
}

export function upcomingEventFacts(event: StoreUpcomingEvent): string[] {
  const facts = [formatWeekdayUtc(startDay(event.startsAtLocal), DATE_WORDS)];
  const time = event.startsAtLocal.slice(11);
  if (time !== "") {
    facts.push(time);
  }
  if (event.eventFormat !== null) {
    facts.push(event.eventFormat);
  }
  if (event.entryFee !== null) {
    facts.push(formatFee(event.entryFee.amount, event.entryFee.currency));
  }
  if (event.registeredCount !== null && event.registeredCount > 0) {
    const registered = formatCount(event.registeredCount);
    facts.push(
      event.capacity !== null && event.capacity > 0
        ? m.stores_spots({ registered, capacity: formatCount(event.capacity) })
        : m.stores_registered({ registered }),
    );
  }
  return facts;
}

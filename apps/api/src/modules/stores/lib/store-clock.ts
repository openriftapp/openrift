import { formatDay } from "@openrift/shared/format-date";
import tzLookup from "@photostructure/tz-lookup";

/** The IANA time zone at a store's coordinates. */
export function storeTimeZone(latitude: number | null, longitude: number | null): string | null {
  return latitude === null || longitude === null ? null : tzLookup(latitude, longitude);
}

/** `YYYY-MM-DDTHH:mm` on the clock of `timeZone`; the UTC day alone without one. */
export function localStart(instant: Date, timeZone: string | null): string {
  if (timeZone === null) {
    return formatDay(instant);
  }
  // Swedish writes dates in ISO order.
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" })
    .format(instant)
    .replace(" ", "T");
}

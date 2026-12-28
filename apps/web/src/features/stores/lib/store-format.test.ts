import type { StoreUpcomingEvent } from "@openrift/shared/types/api/store";
import { describe, expect, it } from "vitest";

import { mapSearchUrl, storeCalendarUrl, upcomingEventFacts } from "./store-format";

function event(overrides: Partial<StoreUpcomingEvent> = {}): StoreUpcomingEvent {
  return {
    name: "Summoner Skirmish",
    startsAtLocal: "2026-12-28T18:30",
    eventFormat: "Constructed",
    entryFee: { amount: 10, currency: "EUR" },
    registeredCount: 14,
    capacity: 24,
    url: "https://example.test/event",
    ...overrides,
  };
}

describe("upcomingEventFacts", () => {
  it("lists the weekday, time, format, fee and spots", () => {
    expect(upcomingEventFacts(event())).toEqual([
      "Monday",
      "18:30",
      "Constructed",
      "€10",
      "14 of 24 registered",
    ]);
  });

  it("leaves out what the listing does not say", () => {
    expect(
      upcomingEventFacts(
        event({
          startsAtLocal: "2026-12-28",
          eventFormat: null,
          entryFee: null,
          registeredCount: 0,
        }),
      ),
    ).toEqual(["Monday"]);
    expect(upcomingEventFacts(event({ capacity: null })).at(-1)).toBe("14 registered");
  });

  it("keeps the cents of a fee that has them", () => {
    expect(upcomingEventFacts(event({ entryFee: { amount: 9.99, currency: "EUR" } }))).toContain(
      "€9.99",
    );
  });
});

describe("store links", () => {
  it("searches the map for the store at its address on one line", () => {
    expect(mapSearchUrl("Bandle Cards", "1 Yordle Lane\nHannover")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Bandle%20Cards%2C%201%20Yordle%20Lane%20Hannover",
    );
  });

  it("points at the store's calendar feed", () => {
    expect(storeCalendarUrl("https://example.test", "bandle-cards")).toBe(
      "https://example.test/api/v1/stores/bandle-cards.ics",
    );
  });
});

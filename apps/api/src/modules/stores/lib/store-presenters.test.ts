import { describe, expect, it } from "vitest";

import type {
  StoreListedEventRow,
  StorePageRow,
  StoreSearchRow,
} from "../repositories/store-pages.js";
import { toSearchResult, toStore, toUpcomingEvent } from "./store-presenters.js";

const STORE: StorePageRow = {
  id: "01a00000-0000-7000-8000-000000000001",
  slug: "bandle-cards",
  name: "Bandle Cards",
  address: "1 Yordle Lane, 30169 Hannover, Germany",
  city: "Hannover",
  country: "DE",
  latitude: 52.37,
  longitude: 9.73,
  website: "https://bandle.example/",
  orgId: null,
  managedSince: null,
  proPaidUntil: null,
  isHidden: false,
  isAddressHidden: false,
  createdAt: new Date("2026-12-27T00:00:00Z"),
  updatedAt: new Date("2026-12-27T00:00:00Z"),
};

const EVENT: StoreListedEventRow = {
  source: "playriftbound",
  externalId: "117000000000000001",
  name: "Summoner Skirmish",
  startAt: new Date("2026-12-28T17:30:00Z"),
  endAtEstimate: null,
  eventFormat: "LIMITED_SEALED",
  entryFeeMinor: 3500,
  entryFeeCurrency: "EUR",
  registeredCount: 14,
  capacity: 24,
};

describe("toStore", () => {
  it("publishes the address, never coordinates, ids or flags", () => {
    expect(toStore(STORE)).toEqual({
      slug: "bandle-cards",
      name: "Bandle Cards",
      address: "1 Yordle Lane, 30169 Hannover, Germany",
      city: "Hannover",
      country: "DE",
      website: "https://bandle.example/",
    });
  });

  it("keeps a hidden address back, but not the town", () => {
    expect(toStore({ ...STORE, isAddressHidden: true })).toMatchObject({
      address: null,
      city: "Hannover",
    });
  });
});

describe("toSearchResult", () => {
  const row: StoreSearchRow = {
    slug: "bandle-cards",
    name: "Bandle Cards",
    country: "DE",
    address: "1 Yordle Lane, Hannover",
    latitude: 52.37,
    longitude: 9.73,
    isAddressHidden: false,
    distanceKm: 3.4567,
    eventName: "Nexus Night",
    eventStartAt: new Date("2026-12-28T17:30:00Z"),
  };

  it("places the store and gives its next event on its own clock", () => {
    expect(toSearchResult(row)).toEqual({
      slug: "bandle-cards",
      name: "Bandle Cards",
      country: "DE",
      address: "1 Yordle Lane, Hannover",
      position: { latitude: 52.37, longitude: 9.73 },
      distanceKm: 3.5,
      nextEvent: { name: "Nexus Night", startsAtLocal: "2026-12-28T18:30" },
    });
  });

  it("gives no position for a store that keeps its address back", () => {
    expect(toSearchResult({ ...row, isAddressHidden: true }).position).toBeNull();
  });
});

describe("toUpcomingEvent", () => {
  it("shows a playriftbound event on the store's clock, with its fee and spots", () => {
    expect(toUpcomingEvent(EVENT, "Europe/Berlin")).toEqual({
      name: "Summoner Skirmish",
      startsAtLocal: "2026-12-28T18:30",
      eventFormat: "Sealed",
      entryFee: { amount: 35, currency: "EUR" },
      registeredCount: 14,
      capacity: 24,
      url: "https://playriftbound.com/en-US/events/117000000000000001",
    });
  });

  it("reads a currency without a minor unit as it is", () => {
    const fee = (entryFeeMinor: number, entryFeeCurrency: string) =>
      toUpcomingEvent({ ...EVENT, entryFeeMinor, entryFeeCurrency }, null).entryFee;
    expect(fee(4000, "KRW")).toEqual({ amount: 4000, currency: "KRW" });
    expect(fee(25_000, "TWD")).toEqual({ amount: 250, currency: "TWD" });
    expect(fee(0, "EUR")).toBeNull();
    expect(fee(100_000, "IDR")).toBeNull();
    expect(fee(500, "euro")).toBeNull();
  });

  it("links a uvsgames event to its own listing", () => {
    const event = toUpcomingEvent(
      {
        ...EVENT,
        source: "uvsgames",
        externalId: "9911",
        eventFormat: "Constructed",
        entryFeeMinor: null,
        entryFeeCurrency: null,
      },
      null,
    );
    expect(event).toMatchObject({
      eventFormat: "Constructed",
      entryFee: null,
      url: "https://locator.riftbound.uvsgames.com/events/9911",
    });
  });
});

import { describe, expect, it } from "vitest";

import {
  presentGroupShop,
  presentShopEvent,
  presentShopSearchResult,
} from "./friend-group-shop-presenters.js";

const STORE_ID = "019f0000-0000-7000-8000-000000000001";

describe("presentGroupShop", () => {
  it("renders the next listing as an ISO instant", () => {
    const shop = {
      storeId: STORE_ID,
      storeSlug: "funtainment-berlin",
      name: "FUNtainment Berlin",
      isManaged: false,
      location: "79-83 Frankfurter Allee, Berlin, 10247, DE",
      upcomingCount: 8,
    };
    expect(presentGroupShop({ ...shop, nextEventAt: new Date("2026-09-11T15:00:00Z") })).toEqual({
      ...shop,
      nextEventAt: "2026-09-11T15:00:00.000Z",
    });
  });

  it("keeps a shop with nothing listed", () => {
    const shop = presentGroupShop({
      storeSlug: "bandle-cards",
      storeId: STORE_ID,
      name: "Dice Heart",
      location: null,
      isManaged: false,
      upcomingCount: 0,
      nextEventAt: null,
    });
    expect(shop.nextEventAt).toBeNull();
    expect(shop.location).toBeNull();
  });
});

describe("presentShopSearchResult", () => {
  it("marks a shop the group already follows", () => {
    const row = { storeId: STORE_ID, name: "Dice Heart", location: null, upcomingCount: 3 };
    expect(presentShopSearchResult(row, new Set([STORE_ID])).linked).toBe(true);
    expect(presentShopSearchResult(row, new Set()).linked).toBe(false);
  });
});

describe("presentShopEvent", () => {
  it("cites the uvsgames listing", () => {
    expect(
      presentShopEvent({
        source: "uvsgames",
        externalId: "9911",
        name: "Nexus Night",
        startAt: new Date("2026-09-11T15:00:00Z"),
        storeId: STORE_ID,
        storeName: "FUNtainment Berlin",
        eventFormat: "Constructed",
      }),
    ).toEqual({
      externalId: "9911",
      name: "Nexus Night",
      startAt: "2026-09-11T15:00:00.000Z",
      storeId: STORE_ID,
      storeName: "FUNtainment Berlin",
      eventFormat: "Constructed",
      url: "https://locator.riftbound.uvsgames.com/events/9911",
    });
  });

  it("cites the playriftbound listing and labels its format", () => {
    expect(
      presentShopEvent({
        source: "playriftbound",
        externalId: "117000000000000001",
        name: "Radiance Pre-Rift",
        startAt: new Date("2026-10-18T15:00:00Z"),
        storeId: STORE_ID,
        storeName: "Bandle City Games",
        eventFormat: "LIMITED_SEALED",
      }),
    ).toMatchObject({
      storeId: STORE_ID,
      eventFormat: "Sealed",
      url: "https://playriftbound.com/en-US/events/117000000000000001",
    });
  });
});

import { describe, expect, it } from "vitest";

import { findSameStoreEvent } from "./same-store-guard.js";

const LIVE = [
  {
    id: "a",
    name: "Nexus Night",
    eventDate: "2026-10-17",
    organizer: "Bandle City Games",
    storeIds: ["store-1"],
  },
  {
    id: "b",
    name: "Radiance Pre-Rift",
    eventDate: "2026-10-17",
    organizer: "Piltover Hobbies",
    storeIds: [],
  },
];

describe("findSameStoreEvent", () => {
  it("finds the same store's event a day apart under a similar name", () => {
    const twin = findSameStoreEvent(
      {
        name: "Nexus Night 1v1",
        eventDate: "2026-10-18",
        organizer: "Bandle City Games GmbH",
        storeId: null,
      },
      LIVE,
    );
    expect(twin?.id).toBe("a");
  });

  it("finds a store under another name by its id", () => {
    const candidate = { name: "Nexus Night", eventDate: "2026-10-17", organizer: "BCG Hannover" };
    expect(findSameStoreEvent({ ...candidate, storeId: "store-1" }, LIVE)?.id).toBe("a");
    expect(findSameStoreEvent({ ...candidate, storeId: "store-2" }, LIVE)).toBeUndefined();
    expect(findSameStoreEvent({ ...candidate, storeId: null }, LIVE)).toBeUndefined();
  });

  it("still goes by the name when the match gave each platform its own store", () => {
    const twin = findSameStoreEvent(
      {
        name: "Nexus Night",
        eventDate: "2026-10-17",
        organizer: "Bandle City Games",
        storeId: "store-2",
      },
      LIVE,
    );
    expect(twin?.id).toBe("a");
  });

  it("lets a different event at the same store on the same day pass", () => {
    expect(
      findSameStoreEvent(
        {
          name: "Radiance Pre-Rift",
          eventDate: "2026-10-17",
          organizer: "Bandle City Games",
          storeId: null,
        },
        LIVE,
      ),
    ).toBeUndefined();
  });

  it("lets the same name at another store, or two days away, pass", () => {
    expect(
      findSameStoreEvent(
        { name: "Nexus Night", eventDate: "2026-10-17", organizer: "Zaun Card Den", storeId: null },
        LIVE,
      ),
    ).toBeUndefined();
    expect(
      findSameStoreEvent(
        {
          name: "Nexus Night",
          eventDate: "2026-10-19",
          organizer: "Bandle City Games",
          storeId: null,
        },
        LIVE,
      ),
    ).toBeUndefined();
  });

  it("never matches without a store on either side", () => {
    expect(
      findSameStoreEvent(
        { name: "Nexus Night", eventDate: "2026-10-17", organizer: null, storeId: null },
        LIVE,
      ),
    ).toBeUndefined();
    expect(
      findSameStoreEvent(
        {
          name: "Nexus Night",
          eventDate: "2026-10-17",
          organizer: "Bandle City Games",
          storeId: null,
        },
        [{ id: "a", name: "Nexus Night", eventDate: "2026-10-17", organizer: null, storeIds: [] }],
      ),
    ).toBeUndefined();
  });
});

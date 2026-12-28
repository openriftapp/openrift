import type { CopyResponse } from "@openrift/shared/types/api/collection";
import { describe, expect, it } from "vitest";

import { stubCopy } from "@/test/factories";

import {
  aggregateDeckBuildingCounts,
  aggregateScopedCount,
  aggregateScopedTotals,
  countExcludedAsAvailable,
  sumCounts,
  tileOwnedCounts,
} from "./use-owned-count";

describe("sumCounts", () => {
  it("adds the two maps key by key", () => {
    expect(sumCounts({ garen: 1, jinx: 2 }, { garen: 2, annie: 1 })).toEqual({
      garen: 3,
      jinx: 2,
      annie: 1,
    });
  });
});

function copy(printingId: string, collectionId: string, groupId: string | null): CopyResponse {
  return stubCopy({ id: `${collectionId}:${printingId}`, printingId, collectionId, groupId });
}

describe("aggregateScopedCount", () => {
  it("excludes group-collection copies from the global owned total", () => {
    const copies = [
      copy("garen", "personal-1", null),
      copy("garen", "personal-1", null),
      copy("garen", "bulkbox", "group-1"),
      copy("garen", "bulkbox", "group-1"),
      copy("garen", "bulkbox", "group-1"),
    ];

    expect(aggregateScopedCount(copies)).toEqual({ count: 2, totalCount: 2 });
  });

  it("counts every copy in a group collection for its in-collection figure but keeps the global total personal-only", () => {
    const copies = [
      copy("garen", "personal-1", null),
      copy("garen", "bulkbox", "group-1"),
      copy("garen", "bulkbox", "group-1"),
    ];

    expect(aggregateScopedCount(copies, "bulkbox")).toEqual({ count: 2, totalCount: 1 });
  });

  it("reports zero owned for a card the viewer holds only inside a group collection", () => {
    const copies = [copy("garen", "bulkbox", "group-1")];

    expect(aggregateScopedCount(copies)).toEqual({ count: 0, totalCount: 0 });
  });
});

describe("aggregateScopedTotals", () => {
  it("builds a personal-only per-printing map, dropping group-only printings", () => {
    const copies = [
      copy("garen", "personal-1", null),
      copy("garen", "personal-1", null),
      copy("garen", "bulkbox", "group-1"),
      copy("lux", "bulkbox", "group-1"),
    ];

    const result = aggregateScopedTotals(copies, ["garen", "lux"]);

    expect(result.allTotals).toEqual({ garen: 2 });
    expect(result.allTotal).toBe(2);
    expect(result.totals).toEqual(result.allTotals);
  });

  it("scopes per-printing totals to a group collection while keeping the global map personal-only", () => {
    const copies = [
      copy("garen", "personal-1", null),
      copy("garen", "bulkbox", "group-1"),
      copy("lux", "bulkbox", "group-1"),
    ];

    const result = aggregateScopedTotals(copies, ["garen", "lux"], "bulkbox");

    expect(result.totals).toEqual({ garen: 1, lux: 1 });
    expect(result.total).toBe(2);
    expect(result.allTotals).toEqual({ garen: 1 });
    expect(result.allTotal).toBe(1);
  });
});

describe("proxy copies", () => {
  const proxy = (printingId: string, collectionId: string) =>
    stubCopy({ printingId, collectionId, isProxy: true });

  it("counts only originals in a collection but keeps its proxies removable", () => {
    const copies = [copy("garen", "deck-box", null), proxy("garen", "deck-box")];

    expect(aggregateScopedCount(copies, "deck-box")).toEqual({ count: 1, totalCount: 1 });
    expect(aggregateScopedTotals(copies, ["garen"], "deck-box")).toMatchObject({
      totals: { garen: 1 },
      allTotals: { garen: 1 },
      removable: { garen: 2 },
    });
  });

  it("leaves proxies out of the deck-building stock", () => {
    const counts = aggregateDeckBuildingCounts([proxy("garen", "shelf")], new Map());

    expect(counts.available).toEqual({});
    expect(counts.locked).toEqual({});
  });
});

describe("aggregateDeckBuildingCounts", () => {
  // "red-box" is a deck's home collection: excluded from deck building in
  // general, but the deck stored in it must still see its own cards.
  const availability = new Map([
    ["open-shelf", true],
    ["red-box", false],
    ["blue-box", false],
  ]);

  it("locks copies in an excluded collection when no collection is exempt", () => {
    const copies = [copy("garen", "open-shelf", null), copy("garen", "red-box", null)];

    const result = aggregateDeckBuildingCounts(copies, availability);

    expect(result.available).toEqual({ garen: 1 });
    expect(result.locked).toEqual({ garen: 1 });
    expect(result.lockedExcluded).toEqual({ garen: 1 });
  });

  it("counts copies in the exempt collection as available", () => {
    const copies = [copy("garen", "open-shelf", null), copy("garen", "red-box", null)];

    const result = aggregateDeckBuildingCounts(copies, availability, "red-box");

    expect(result.available).toEqual({ garen: 2 });
    expect(result.locked).toEqual({});
    expect(result.lockedExcluded).toEqual({});
  });

  it("keeps another excluded collection locked", () => {
    const copies = [copy("garen", "red-box", null), copy("garen", "blue-box", null)];

    const result = aggregateDeckBuildingCounts(copies, availability, "red-box");

    expect(result.available).toEqual({ garen: 1 });
    expect(result.lockedExcluded).toEqual({ garen: 1 });
  });

  it("changes nothing when the exempt collection is already available", () => {
    const copies = [copy("garen", "open-shelf", null), copy("garen", "red-box", null)];

    const exempt = aggregateDeckBuildingCounts(copies, availability, "open-shelf");

    expect(exempt).toEqual(aggregateDeckBuildingCounts(copies, availability));
  });

  it("still locks loaned and reserved copies from the exempt collection", () => {
    const copies = [
      stubCopy({ printingId: "garen", collectionId: "red-box", groupId: null, onLoan: true }),
      stubCopy({ printingId: "garen", collectionId: "red-box", groupId: null, reserved: true }),
      copy("garen", "red-box", null),
    ];

    const result = aggregateDeckBuildingCounts(copies, availability, "red-box");

    expect(result.available).toEqual({ garen: 1 });
    expect(result.lockedLoaned).toEqual({ garen: 1 });
    expect(result.lockedReserved).toEqual({ garen: 1 });
    expect(result.lockedExcluded).toEqual({});
  });

  it("treats a null exemption like no exemption", () => {
    const copies = [copy("garen", "red-box", null)];

    const result = aggregateDeckBuildingCounts(copies, availability, null);

    expect(result.available).toEqual({});
    expect(result.lockedExcluded).toEqual({ garen: 1 });
  });

  it("counts a group collection's copies when it is the deck's home box", () => {
    const groupAvailability = new Map([["shared-box", false]]);
    const copies = [copy("garen", "shared-box", "group-1")];

    expect(aggregateDeckBuildingCounts(copies, groupAvailability).available).toEqual({});
    expect(aggregateDeckBuildingCounts(copies, groupAvailability, "shared-box").available).toEqual({
      garen: 1,
    });
  });
});

describe("countExcludedAsAvailable", () => {
  const availability = new Map([
    ["open-shelf", true],
    ["red-box", false],
  ]);

  it("moves copies in excluded collections into the available stock", () => {
    const copies = [copy("garen", "open-shelf", null), copy("garen", "red-box", null)];

    const result = countExcludedAsAvailable(aggregateDeckBuildingCounts(copies, availability));

    expect(result.available).toEqual({ garen: 2 });
    expect(result.locked).toEqual({});
    expect(result.lockedExcluded).toEqual({});
  });

  it("keeps loaned and reserved copies locked", () => {
    const copies = [
      stubCopy({ printingId: "garen", collectionId: "red-box", groupId: null, onLoan: true }),
      stubCopy({ printingId: "garen", collectionId: "red-box", groupId: null, reserved: true }),
      copy("garen", "red-box", null),
    ];

    const result = countExcludedAsAvailable(aggregateDeckBuildingCounts(copies, availability));

    expect(result.available).toEqual({ garen: 1 });
    expect(result.locked).toEqual({ garen: 2 });
    expect(result.lockedLoaned).toEqual({ garen: 1 });
    expect(result.lockedReserved).toEqual({ garen: 1 });
  });

  it("leaves group copies the viewer has not opted into out", () => {
    const copies = [copy("garen", "shared-box", "group-1")];

    const result = countExcludedAsAvailable(
      aggregateDeckBuildingCounts(copies, new Map([["shared-box", false]])),
    );

    expect(result.available).toEqual({});
  });
});

describe("tileOwnedCounts", () => {
  const data = {
    totals: { "p-x": 0, "p-y": 2 },
    total: 2,
    allTotal: 5,
    removable: { "p-x": 1, "p-y": 2 },
  };

  it("keeps the sibling total on a printing the viewer owns none of", () => {
    expect(tileOwnedCounts(data, "p-x", ["p-x", "p-y"])).toEqual({
      count: 0,
      total: 2,
      totalCount: 2,
      allTotal: 5,
      removable: 1,
    });
  });

  it("widens the count over the tile's siblings", () => {
    expect(tileOwnedCounts(data, "p-y", ["p-x", "p-y"])).toMatchObject({
      count: 2,
      totalCount: 2,
    });
  });

  it("drops the sibling total when the tile stands for one printing", () => {
    expect(tileOwnedCounts(data, "p-y", ["p-y"]).totalCount).toBeUndefined();
  });

  it("drops the sibling total in printings view, where a tile has no siblings", () => {
    expect(tileOwnedCounts(data, "p-y", undefined).totalCount).toBeUndefined();
  });

  it("reads zero everywhere while the query is still loading", () => {
    expect(tileOwnedCounts(undefined, "p-x", ["p-x", "p-y"])).toEqual({
      count: 0,
      total: 0,
      totalCount: undefined,
      allTotal: 0,
      removable: 0,
    });
  });
});

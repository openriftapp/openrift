import { describe, expect, it } from "vitest";

import { stubCardOwnership } from "@/test/factories";

import { borrowedLenderShares, lockedReasonShares } from "./deck-ownership-reasons";

describe("lockedReasonShares", () => {
  it("lists each reason with its count", () => {
    expect(
      lockedReasonShares(
        stubCardOwnership({ locked: 3, lockedLoaned: 1, lockedReserved: 1, lockedExcluded: 1 }),
      ),
    ).toEqual([
      { key: "loan", count: 1 },
      { key: "trade", count: 1 },
      { key: "excluded", count: 1 },
    ]);
  });

  it("puts copies no reason covers under other", () => {
    expect(lockedReasonShares(stubCardOwnership({ locked: 2, lockedLoaned: 1 }))).toEqual([
      { key: "loan", count: 1 },
      { key: "other", count: 1 },
    ]);
  });

  it("returns nothing when no copy is locked", () => {
    expect(lockedReasonShares(stubCardOwnership({ locked: 0 }))).toEqual([]);
  });
});

describe("borrowedLenderShares", () => {
  it("gives each lender their own count", () => {
    expect(
      borrowedLenderShares(3, 0, [
        { name: "Alice", count: 2 },
        { name: "Bob", count: 1 },
      ]),
    ).toEqual([
      { key: "Alice", count: 2 },
      { key: "Bob", count: 1 },
    ]);
  });

  it("caps the lenders at the copies the deck uses", () => {
    expect(
      borrowedLenderShares(2, 0, [
        { name: "Alice", count: 2 },
        { name: "Bob", count: 1 },
      ]),
    ).toEqual([{ key: "Alice", count: 2 }]);
  });

  it("leaves copies without a known lender unnamed", () => {
    expect(borrowedLenderShares(2, 0, [])).toEqual([{ key: null, count: 2 }]);
  });

  it("skips the copies earlier deck entries already took", () => {
    expect(
      borrowedLenderShares(1, 1, [
        { name: "Alice", count: 1 },
        { name: "Bob", count: 1 },
      ]),
    ).toEqual([{ key: "Bob", count: 1 }]);
  });
});

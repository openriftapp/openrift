import { describe, expect, it } from "vitest";

import type { SupplyEntry } from "../../groups/repositories/friend-group-matches-shared.js";
import type { DemandPiece } from "./store-demand.js";
import { countDemand, offeredPieces, offerersOf } from "./store-demand.js";

const NOW = new Date("2027-01-10T12:00:00Z");

function piece(overrides: Partial<DemandPiece>): DemandPiece {
  return {
    cardId: "jinx",
    printingId: null,
    isLimited: false,
    userId: "u1",
    copies: 1,
    addedAt: null,
    ...overrides,
  };
}

function offer(overrides: Partial<SupplyEntry>): SupplyEntry {
  return {
    copyId: "c1",
    cardId: "jinx",
    printingId: "p1",
    ownerUserId: "u1",
    sellEntryId: "e1",
    sellListId: "l1",
    sellListName: "Spares",
    createdAt: new Date("2027-01-01T00:00:00Z"),
    ...overrides,
  } as SupplyEntry;
}

describe("countDemand", () => {
  it("counts a player once for a card, and each version on its own", () => {
    const [row] = countDemand(
      [
        piece({ copies: 3 }),
        piece({ printingId: "p1", copies: 1 }),
        piece({ printingId: "p1", userId: "u2", copies: 2 }),
      ],
      NOW,
    );
    expect(row).toMatchObject({
      players: 2,
      copies: 6,
      versions: [
        { printingId: null, players: 1, copies: 3 },
        { printingId: "p1", players: 2, copies: 3 },
      ],
    });
  });

  it("keeps wishes for some versions apart from wishes for any", () => {
    const [row] = countDemand([piece({}), piece({ isLimited: true, userId: "u2" })], NOW);
    expect(row?.versions.map(({ isLimited, players }) => [isLimited, players])).toEqual([
      [false, 1],
      [true, 1],
    ]);
  });

  it("puts the card that most players want first", () => {
    const rows = countDemand(
      [piece({ cardId: "yasuo", copies: 9 }), piece({ userId: "u1" }), piece({ userId: "u2" })],
      NOW,
    );
    expect(rows.map((row) => row.cardId)).toEqual(["jinx", "yasuo"]);
  });

  it("marks what was added in the last seven days, and never what a rule added", () => {
    const isNew = (addedAt: string | null) =>
      countDemand([piece({ addedAt: addedAt === null ? null : new Date(addedAt) })], NOW)[0]?.isNew;
    expect(isNew("2027-01-03T12:00:01Z")).toBe(true);
    expect(isNew("2027-01-03T12:00:00Z")).toBe(false);
    expect(isNew(null)).toBe(false);
  });
});

describe("offeredPieces", () => {
  it("counts a copy on two lists once, dated by the one it was put on by hand", () => {
    const byHand = offer({});
    const byRule = offer({ sellListId: "l2", sellEntryId: null });
    for (const supply of [
      [byHand, byRule],
      [byRule, byHand],
    ]) {
      expect(offeredPieces(supply)).toEqual([
        expect.objectContaining({ copies: 1, addedAt: byHand.createdAt }),
      ]);
    }
  });
});

describe("offerersOf", () => {
  it("lists who offers the card, with the lists it is on", () => {
    const items = offerersOf("jinx", {
      supply: [
        offer({}),
        offer({ sellListId: "l2", sellListName: "Binder" }),
        offer({ copyId: "c2", ownerUserId: "u2", sellListId: "l3" }),
        offer({ copyId: "c3", cardId: "yasuo" }),
      ],
      ownerNames: new Map([
        ["u1", "Renata"],
        ["u2", "Corki"],
      ]),
    });
    expect(items).toEqual([
      expect.objectContaining({ name: "Corki", copies: 1 }),
      {
        userId: "u1",
        name: "Renata",
        copies: 1,
        lists: ["Spares", "Binder"],
      },
    ]);
  });
});

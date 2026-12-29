import { describe, expect, it } from "vitest";

import { mergeBuyLines, planSellReplace } from "./store-list-plan.js";

const jinx = { printingId: "jinx", condition: null };

describe("planSellReplace", () => {
  it("leaves copies alone that stay at their price", () => {
    const listed = [{ ...jinx, priceCents: 250, copyIds: ["a", "b"] }];
    expect(planSellReplace(listed, [{ ...jinx, priceCents: 250, quantity: 2 }])).toEqual({
      add: [],
      reprice: [],
      removeCopyIds: [],
    });
  });

  it("reprices copies before it adds or removes any", () => {
    const listed = [{ ...jinx, priceCents: 250, copyIds: ["a", "b", "c"] }];
    expect(planSellReplace(listed, [{ ...jinx, priceCents: 300, quantity: 2 }])).toEqual({
      add: [],
      reprice: [{ copyIds: ["a", "b"], priceCents: 300 }],
      removeCopyIds: ["c"],
    });
    expect(planSellReplace(listed, [{ ...jinx, priceCents: null, quantity: 5 }])).toEqual({
      add: [{ ...jinx, priceCents: null, quantity: 2 }],
      reprice: [{ copyIds: ["a", "b", "c"], priceCents: null }],
      removeCopyIds: [],
    });
  });

  it("keeps the copies already at a wanted price and moves only the others", () => {
    const listed = [
      { ...jinx, priceCents: 200, copyIds: ["a"] },
      { ...jinx, priceCents: 300, copyIds: ["b"] },
    ];
    const wanted = [
      { ...jinx, priceCents: 300, quantity: 1 },
      { ...jinx, priceCents: 400, quantity: 1 },
    ];
    expect(planSellReplace(listed, wanted)).toEqual({
      add: [],
      reprice: [{ copyIds: ["a"], priceCents: 400 }],
      removeCopyIds: [],
    });
  });

  it("treats another condition as another card, and clears what is not wanted", () => {
    const listed = [{ ...jinx, priceCents: 250, copyIds: ["a"] }];
    const played = { ...jinx, condition: "played", priceCents: 250, quantity: 1 };
    expect(planSellReplace(listed, [played, { ...played, quantity: 2 }])).toEqual({
      add: [{ ...played, quantity: 3 }],
      reprice: [],
      removeCopyIds: ["a"],
    });
  });
});

describe("mergeBuyLines", () => {
  it("adds up repeated lines, keeps any version apart, and caps the quantity", () => {
    const line = { cardId: "yasuo", printingId: null, quantity: 60, priceCents: 500 };
    expect(
      mergeBuyLines(
        [line, { ...line, priceCents: null }, { ...line, printingId: "p-1", quantity: 1 }],
        99,
      ),
    ).toEqual([
      { ...line, quantity: 99 },
      { ...line, printingId: "p-1", quantity: 1 },
    ]);
  });
});

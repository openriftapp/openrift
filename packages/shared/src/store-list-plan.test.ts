import { describe, expect, it } from "vitest";

import {
  keepHeldLines,
  mergeBuyLines,
  overrideBuyLines,
  overrideSellLines,
  planSellReplace,
} from "./store-list-plan.js";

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

describe("overrideSellLines", () => {
  const vi = { printingId: "vi", condition: "good", priceCents: 100 };
  const listed = [
    { ...jinx, priceCents: 250, copyIds: ["a", "b", "c"] },
    { ...jinx, priceCents: 400, copyIds: ["e"] },
    { ...vi, copyIds: ["d"] },
  ];

  it("replaces every price of a sent card and leaves the other cards as they are", () => {
    expect(overrideSellLines(listed, [{ ...jinx, priceCents: 300, quantity: 2 }])).toEqual([
      { ...vi, quantity: 1 },
      { ...jinx, priceCents: 300, quantity: 2 },
    ]);
  });

  it("drops a card set to 0 whatever its price, and adds one that was not listed", () => {
    const ekko = { printingId: "ekko", condition: null, priceCents: null, quantity: 2 };
    expect(overrideSellLines(listed, [{ ...jinx, priceCents: null, quantity: 0 }, ekko])).toEqual([
      { ...vi, quantity: 1 },
      ekko,
    ]);
  });

  it("keeps another condition of the same printing apart", () => {
    const played = { ...jinx, condition: "played", priceCents: 90, quantity: 1 };
    expect(overrideSellLines(listed, [played])).toEqual([
      { ...jinx, priceCents: 250, quantity: 3 },
      { ...jinx, priceCents: 400, quantity: 1 },
      { ...vi, quantity: 1 },
      played,
    ]);
  });
});

describe("keepHeldLines", () => {
  const line = { ...jinx, priceCents: 250 };

  it("raises a line to what requests need of it and counts the copies kept", () => {
    expect(
      keepHeldLines(
        [{ ...line, quantity: 1 }],
        [
          { ...line, quantity: 3 },
          { printingId: "vi", condition: "good", priceCents: 100, quantity: 2 },
        ],
      ),
    ).toEqual({
      lines: [
        { ...line, quantity: 3 },
        { printingId: "vi", condition: "good", priceCents: 100, quantity: 2 },
      ],
      held: 4,
    });
  });

  it("changes nothing when the wanted lines already cover the requests", () => {
    expect(keepHeldLines([{ ...line, quantity: 5 }], [{ ...line, quantity: 2 }])).toEqual({
      lines: [{ ...line, quantity: 5 }],
      held: 0,
    });
  });

  it("takes a copy kept at its requested price out of the card's new price", () => {
    const repriced = { ...line, priceCents: 300, quantity: 2 };
    expect(keepHeldLines([repriced], [{ ...line, quantity: 1 }])).toEqual({
      lines: [
        { ...repriced, quantity: 1 },
        { ...line, quantity: 1 },
      ],
      held: 1,
    });
  });

  it("never takes a copy that another request needs", () => {
    const other = { ...line, priceCents: 300 };
    expect(
      keepHeldLines(
        [{ ...other, quantity: 1 }],
        [
          { ...line, quantity: 2 },
          { ...other, quantity: 1 },
        ],
      ),
    ).toEqual({
      lines: [
        { ...other, quantity: 1 },
        { ...line, quantity: 2 },
      ],
      held: 2,
    });
  });
});

describe("overrideBuyLines", () => {
  it("sets quantity and price of the sent lines and drops those set to 0", () => {
    const yasuo = { cardId: "yasuo", printingId: null, quantity: 2, priceCents: 500 };
    const foil = { cardId: "", printingId: "p-1", quantity: 1, priceCents: null };
    expect(
      overrideBuyLines(
        [yasuo, foil],
        [
          { ...yasuo, quantity: 4, priceCents: 450 },
          { ...foil, quantity: 0 },
          { cardId: "", printingId: "p-2", quantity: 1, priceCents: 100 },
        ],
      ),
    ).toEqual([
      { ...yasuo, quantity: 4, priceCents: 450 },
      { cardId: "", printingId: "p-2", quantity: 1, priceCents: 100 },
    ]);
  });
});

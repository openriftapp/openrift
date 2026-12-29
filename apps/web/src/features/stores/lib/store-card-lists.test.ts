import { describe, expect, it } from "vitest";

import { countCards, countMatches, matchesFirst } from "./store-card-lists";

const rows = [
  { name: "Jinx", printingId: "p-1", quantity: 2, isMatch: false },
  { name: "Ahri", printingId: "p-2", quantity: 1, isMatch: true },
  { name: "Yasuo", printingId: "p-3", quantity: 3, isMatch: false },
  { name: "Viktor", printingId: "p-4", quantity: 1, isMatch: true },
];

describe("store card lists", () => {
  it("puts matches first and keeps the store's order otherwise", () => {
    expect(matchesFirst(rows).map((row) => row.name)).toEqual(["Ahri", "Viktor", "Jinx", "Yasuo"]);
  });

  it("counts copies, but each matching card once", () => {
    expect(countCards(rows)).toBe(7);
    expect(countMatches(rows)).toBe(2);
    const played = { ...rows[1]!, quantity: 4 };
    expect(countMatches([...rows, played])).toBe(2);
    const wanted = { quantity: 1, isMatch: true, cardId: "yasuo" };
    expect(
      countMatches([
        { ...wanted, printingId: null },
        { ...wanted, printingId: "p-3" },
      ]),
    ).toBe(1);
    expect(countCards([])).toBe(0);
  });
});

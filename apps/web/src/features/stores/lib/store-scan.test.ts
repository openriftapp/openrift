import { describe, expect, it } from "vitest";

import { batchCards, batchLines, wasRefused } from "./store-scan";

const batch = {
  id: "batch",
  rows: [
    { printingId: "jinx", count: 3 },
    { printingId: "yasuo", count: 1 },
  ],
};

describe("batchLines", () => {
  it("gives every card the condition of the stack and no price", () => {
    expect(batchCards(batch)).toBe(4);
    expect(batchLines(batch, "near-mint")).toEqual([
      { printingId: "jinx", condition: "near-mint", quantity: 3, priceCents: null },
      { printingId: "yasuo", condition: "near-mint", quantity: 1, priceCents: null },
    ]);
  });
});

describe("wasRefused", () => {
  const failure = (status?: number) => Object.assign(new Error("no"), { status });

  it("tells a refusal from a lost answer", () => {
    expect([400, 403, 409].map((status) => wasRefused(failure(status)))).toEqual([
      true,
      true,
      true,
    ]);
    expect(wasRefused(failure(408))).toBe(false);
    expect(wasRefused(failure(504))).toBe(false);
    expect(wasRefused(new TypeError("Failed to fetch"))).toBe(false);
  });
});

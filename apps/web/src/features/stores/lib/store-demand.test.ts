import type { StoreDemandCard } from "@openrift/shared/types/api/store-demand";
import { describe, expect, it } from "vitest";

import { stubPrinting } from "@/test/factories";

import { inOrder, versionChoices } from "./store-demand";

const card = (cardId: string, addedAt: string | null): StoreDemandCard => ({
  cardId,
  addedAt,
  isNew: false,
  players: 1,
  copies: 1,
  versions: [
    { printingId: null, isLimited: false, players: 1, copies: 1 },
    { printingId: "foil", isLimited: false, players: 1, copies: 1 },
  ],
});

describe("inOrder", () => {
  it("puts the latest first, and cards without a date last", () => {
    const rows = [card("a", null), card("b", "2027-01-01"), card("c", "2027-01-05")];
    expect(inOrder(rows, "newest").map((row) => row.cardId)).toEqual(["c", "b", "a"]);
    expect(inOrder(rows, "players")).toEqual(rows);
  });
});

describe("versionChoices", () => {
  it("offers the version players named first, and both sides of a card once", () => {
    const printings = ["normal", "normal", "foil"].map((printingId) =>
      stubPrinting({ printingId }),
    );
    expect(versionChoices(card("a", null), printings).map((row) => row.printingId)).toEqual([
      "foil",
      "normal",
    ]);
  });
});

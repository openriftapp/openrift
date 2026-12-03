import { describe, expect, it } from "vitest";

import { bulkShiftLabels } from "./bulk-shift-labels";

describe("bulkShiftLabels", () => {
  it("shows no bulk labels without shift", () => {
    expect(bulkShiftLabels({ deckQuantity: 3, remainingCount: 2 })).toEqual({});
  });

  it("labels both buttons with the counts they would move", () => {
    expect(bulkShiftLabels({ shiftHeld: true, deckQuantity: 3, remainingCount: 2 })).toEqual({
      add: "+2",
      remove: "-3",
    });
  });

  it("keeps single steps when only one copy would move", () => {
    expect(bulkShiftLabels({ shiftHeld: true, deckQuantity: 1, remainingCount: 1 })).toEqual({
      add: undefined,
      remove: undefined,
    });
  });

  it("drops the bulk add once the deck is at its limit", () => {
    expect(
      bulkShiftLabels({ shiftHeld: true, deckQuantity: 2, remainingCount: 3, maxReached: true }),
    ).toEqual({ add: undefined, remove: "-2" });
  });

  it("keeps a text add button single-step unless it also shows the plus icon", () => {
    const base = { shiftHeld: true, deckQuantity: 0, remainingCount: 3, addLabel: "Set" };
    expect(bulkShiftLabels(base).add).toBeUndefined();
    expect(bulkShiftLabels({ ...base, addIcon: true }).add).toBe("+3");
  });
});

import type { StoreHoursSlot } from "@openrift/shared/contracts/stores";
import { describe, expect, it } from "vitest";

import { hoursRowDays, hoursRows, hoursRowTimes } from "./store-hours";

const DAY: StoreHoursSlot[] = [{ from: "10:00", to: "19:00" }];
const SPLIT: StoreHoursSlot[] = [
  { from: "10:00", to: "13:00" },
  { from: "14:00", to: "18:00" },
];

describe("hoursRows", () => {
  it("joins neighbouring days with the same hours", () => {
    const rows = hoursRows([DAY, DAY, DAY, DAY, DAY, SPLIT, []]);
    expect(rows.map((row) => [hoursRowDays(row), hoursRowTimes(row)])).toEqual([
      ["Monday to Friday", "10:00–19:00"],
      ["Saturday", "10:00–13:00, 14:00–18:00"],
      ["Sunday", "Closed"],
    ]);
  });

  it("does not join equal days across a different one", () => {
    expect(hoursRows([DAY, [], DAY, [], [], [], []]).map((row) => hoursRowDays(row))).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday to Sunday",
    ]);
  });
});

import { describe, expect, it } from "vitest";

import { localStart, storeTimeZone } from "./store-clock.js";

describe("storeTimeZone", () => {
  it("finds the zone at the store's coordinates", () => {
    expect(storeTimeZone(52.37, 9.73)).toBe("Europe/Berlin");
    expect(storeTimeZone(-33.87, 151.2)).toBe("Australia/Sydney");
  });

  it("is null without coordinates", () => {
    expect(storeTimeZone(null, 9.73)).toBeNull();
    expect(storeTimeZone(52.37, null)).toBeNull();
  });
});

describe("localStart", () => {
  it("follows the store's clock through daylight saving", () => {
    expect(localStart(new Date("2026-12-28T17:30:00Z"), "Europe/Berlin")).toBe("2026-12-28T18:30");
    expect(localStart(new Date("2026-07-28T17:30:00Z"), "Europe/Berlin")).toBe("2026-07-28T19:30");
  });

  it("uses the store's own day when that is not the UTC day", () => {
    expect(localStart(new Date("2026-12-28T23:30:00Z"), "Asia/Seoul")).toBe("2026-12-29T08:30");
    expect(localStart(new Date("2026-12-28T05:00:00Z"), "America/Chicago")).toBe(
      "2026-12-27T23:00",
    );
  });

  it("gives the day alone without a time zone", () => {
    expect(localStart(new Date("2026-12-28T17:30:00Z"), null)).toBe("2026-12-28");
  });
});

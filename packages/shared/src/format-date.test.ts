import { describe, expect, it } from "vitest";

import {
  DAY_MS,
  dateLeafParts,
  dateLeafPartsUtc,
  ENGLISH_DATE_WORDS,
  formatCompactUtcStamp,
  formatDay,
  formatDayLocal,
  localDayDiff,
  shiftUtcDay,
  formatDayTime,
  formatDayTimeLocal,
  formatFileStamp,
  formatTimeLocal,
  formatTimeUtc,
  MINUTE_MS,
  utcDayDiff,
  formatDayMonthYear,
  formatShortDay,
  formatShortDayYear,
  formatMonth,
  formatMonthYear,
  formatRelativeDay,
  formatRelativeTime,
  formatWeekdayDayLocal,
  formatWeekdayLocal,
  formatWeekdayUtc,
  HOUR_MS,
  todayUtc,
} from "./format-date.js";
import type { DateWords } from "./format-date.js";

const NOW = new Date("2026-06-08T12:00:00.000Z");

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function ago(ms: number): string {
  return new Date(NOW.getTime() - ms).toISOString();
}

function ahead(ms: number): string {
  return new Date(NOW.getTime() + ms).toISOString();
}

describe("formatDay", () => {
  it("passes a date-only string through unchanged", () => {
    expect(formatDay("2026-08-15")).toBe("2026-08-15");
  });

  it("takes the UTC calendar day of an instant", () => {
    expect(formatDay("2026-08-15T22:30:00.000Z")).toBe("2026-08-15");
  });

  it("does not shift the day for an instant late in the UTC evening", () => {
    expect(formatDay("2026-08-15T23:59:59.999Z")).toBe("2026-08-15");
  });

  it("accepts a Date", () => {
    expect(formatDay(new Date("2026-03-01T00:00:00.000Z"))).toBe("2026-03-01");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatDay("not a date")).toBe("");
    expect(formatDay("")).toBe("");
  });
});

describe("formatMonth", () => {
  it("renders the UTC month", () => {
    expect(formatMonth("2026-08-15")).toBe("2026-08");
    expect(formatMonth("2026-01-01T00:00:00.000Z")).toBe("2026-01");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatMonth("nope")).toBe("");
  });
});

describe("formatMonthYear", () => {
  it("spells out the UTC month and year", () => {
    expect(formatMonthYear("2026-03-06T10:00:00.000Z")).toBe("March 2026");
    expect(formatMonthYear("2025-12-31T23:30:00.000Z")).toBe("December 2025");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatMonthYear("nope")).toBe("");
  });
});

describe("formatDayMonthYear", () => {
  it("spells out the UTC day, month and year", () => {
    expect(formatDayMonthYear("2025-10-31")).toBe("31 October 2025");
    expect(formatDayMonthYear("2025-12-31T23:30:00.000Z")).toBe("31 December 2025");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatDayMonthYear("nope")).toBe("");
  });
});

describe("formatShortDay", () => {
  it("renders the UTC day with a short month", () => {
    expect(formatShortDay("2025-10-06")).toBe("Oct 6");
    expect(formatShortDay("2025-12-31T23:30:00.000Z")).toBe("Dec 31");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatShortDay("nope")).toBe("");
  });
});

describe("formatShortDayYear", () => {
  it("renders the UTC day with a short month and the year", () => {
    expect(formatShortDayYear("2025-10-06")).toBe("Oct 6, 2025");
    expect(formatShortDayYear("2026-01-01T00:30:00.000Z")).toBe("Jan 1, 2026");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatShortDayYear("nope")).toBe("");
  });
});

describe("formatDayTime", () => {
  it("renders a UTC instant to minute precision", () => {
    expect(formatDayTime("2099-12-31T23:59:30.000Z")).toBe("2099-12-31 23:59");
  });

  it("truncates rather than rounds the seconds", () => {
    expect(formatDayTime("2026-08-15T14:30:59.999Z")).toBe("2026-08-15 14:30");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatDayTime("nope")).toBe("");
  });
});

describe("formatDayLocal", () => {
  it("renders the day in the running timezone", () => {
    expect(formatDayLocal(new Date(2026, 7, 15, 23, 30))).toBe("2026-08-15");
  });

  it("zero-pads month and day", () => {
    expect(formatDayLocal(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatDayLocal("nope")).toBe("");
  });
});

describe("formatTimeLocal", () => {
  it("renders 24-hour time in the running timezone", () => {
    expect(formatTimeLocal(new Date(2026, 7, 15, 14, 30))).toBe("14:30");
  });

  it("uses a 24-hour clock past noon rather than an am/pm form", () => {
    expect(formatTimeLocal(new Date(2026, 7, 15, 23, 5))).toBe("23:05");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatTimeLocal("nope")).toBe("");
  });
});

describe("formatDayTimeLocal", () => {
  it("renders an instant in the running timezone", () => {
    expect(formatDayTimeLocal(new Date(2026, 7, 15, 14, 30))).toBe("2026-08-15 14:30");
  });

  it("zero-pads every part", () => {
    expect(formatDayTimeLocal(new Date(2026, 0, 5, 9, 7))).toBe("2026-01-05 09:07");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatDayTimeLocal("nope")).toBe("");
  });
});

describe("formatWeekdayUtc", () => {
  it("names the calendar day's weekday", () => {
    expect(formatWeekdayUtc("2026-12-28")).toBe("Monday");
    expect(formatWeekdayUtc("nonsense")).toBe("");
  });
});

describe("formatWeekdayLocal", () => {
  it("names the weekday in the running timezone", () => {
    expect(formatWeekdayLocal(new Date(2026, 8, 11, 19, 0))).toBe("Friday");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatWeekdayLocal("nope")).toBe("");
  });
});

describe("formatWeekdayDayLocal", () => {
  it("names the weekday, day and month in the running timezone", () => {
    expect(formatWeekdayDayLocal(new Date(2026, 8, 11, 19, 0))).toBe("Friday, 11 September");
  });

  it("leaves the day unpadded", () => {
    expect(formatWeekdayDayLocal(new Date(2026, 9, 1, 0, 0))).toBe("Thursday, 1 October");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatWeekdayDayLocal("nope")).toBe("");
  });
});

describe("formatFileStamp", () => {
  it("writes the UTC instant to the second with dashes for colons", () => {
    expect(formatFileStamp(new Date("2026-10-04T20:21:06.789Z"))).toBe("2026-10-04T20-21-06");
  });

  it("zero-pads single-digit fields", () => {
    expect(formatFileStamp(new Date("2026-01-05T09:07:03.000Z"))).toBe("2026-01-05T09-07-03");
  });

  it("formats the last second of the year in UTC without colons or milliseconds", () => {
    const date = new Date("2026-12-31T23:59:59.999Z");
    expect(formatFileStamp(date)).toBe(date.toISOString().slice(0, 19).replaceAll(":", "-"));
  });
});

describe("formatCompactUtcStamp", () => {
  it("zero-pads a single-digit month, day, hour, and minute", () => {
    expect(formatCompactUtcStamp(new Date("2026-01-05T09:07:00.000Z"))).toBe("20260105-0907");
  });

  it("accepts a string input", () => {
    expect(formatCompactUtcStamp("2026-08-15T14:30:00.000Z")).toBe("20260815-1430");
  });

  it("takes the UTC calendar day even when it differs from the local one", () => {
    expect(formatCompactUtcStamp(new Date("2026-08-15T23:30:00.000Z"))).toBe("20260815-2330");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatCompactUtcStamp("nope")).toBe("");
  });
});

describe("dateLeafParts", () => {
  it("splits a date into an uppercase month, a bare day and the year", () => {
    expect(dateLeafParts(new Date(2026, 7, 15))).toEqual({
      month: "AUG",
      day: "15",
      year: "2026",
    });
  });

  it("does not pad the day", () => {
    expect(dateLeafParts(new Date(2026, 0, 5))).toEqual({ month: "JAN", day: "5", year: "2026" });
  });

  it("returns empty parts for unparseable input", () => {
    expect(dateLeafParts("nope")).toEqual({ month: "", day: "", year: "" });
  });
});

describe("dateLeafPartsUtc", () => {
  it("splits a date-only day without shifting it into the day before", () => {
    expect(dateLeafPartsUtc("2026-08-01")).toEqual({ month: "AUG", day: "1", year: "2026" });
  });

  it("takes the UTC day of a full instant, not the viewer's", () => {
    expect(dateLeafPartsUtc(new Date("2026-01-01T02:30:00.000Z"))).toEqual({
      month: "JAN",
      day: "1",
      year: "2026",
    });
  });

  it("takes the UTC year too, so a New Year instant does not report the year before", () => {
    expect(dateLeafPartsUtc(new Date("2027-01-01T00:30:00.000Z")).year).toBe("2027");
  });

  it("returns empty parts for unparseable input", () => {
    expect(dateLeafPartsUtc("nope")).toEqual({ month: "", day: "", year: "" });
  });
});

describe("formatRelativeTime", () => {
  it("renders sub-minute past as 'just now'", () => {
    expect(formatRelativeTime(ago(0), { now: NOW })).toBe("just now");
    expect(formatRelativeTime(ago(59 * SECOND), { now: NOW })).toBe("just now");
  });

  it("renders sub-minute future as 'in <1m'", () => {
    expect(formatRelativeTime(ahead(30 * SECOND), { now: NOW })).toBe("in <1m");
  });

  it("renders the past across every bucket", () => {
    expect(formatRelativeTime(ago(MINUTE), { now: NOW })).toBe("1m ago");
    expect(formatRelativeTime(ago(59 * MINUTE), { now: NOW })).toBe("59m ago");
    expect(formatRelativeTime(ago(HOUR), { now: NOW })).toBe("1h ago");
    expect(formatRelativeTime(ago(23 * HOUR), { now: NOW })).toBe("23h ago");
    expect(formatRelativeTime(ago(DAY), { now: NOW })).toBe("1d ago");
    expect(formatRelativeTime(ago(6 * DAY), { now: NOW })).toBe("6d ago");
    expect(formatRelativeTime(ago(7 * DAY), { now: NOW })).toBe("1w ago");
    expect(formatRelativeTime(ago(29 * DAY), { now: NOW })).toBe("4w ago");
    expect(formatRelativeTime(ago(30 * DAY), { now: NOW })).toBe("1mo ago");
    expect(formatRelativeTime(ago(364 * DAY), { now: NOW })).toBe("12mo ago");
    expect(formatRelativeTime(ago(365 * DAY), { now: NOW })).toBe("1y ago");
  });

  it("mirrors the same buckets into the future", () => {
    expect(formatRelativeTime(ahead(5 * MINUTE), { now: NOW })).toBe("in 5m");
    expect(formatRelativeTime(ahead(3 * HOUR), { now: NOW })).toBe("in 3h");
    expect(formatRelativeTime(ahead(2 * DAY), { now: NOW })).toBe("in 2d");
  });

  it("resolves seconds when asked", () => {
    expect(formatRelativeTime(ago(45 * SECOND), { now: NOW, seconds: true })).toBe("45s ago");
    expect(formatRelativeTime(ahead(45 * SECOND), { now: NOW, seconds: true })).toBe("in 45s");
  });

  it("carries minutes alongside hours when asked", () => {
    expect(formatRelativeTime(ahead(2 * HOUR + 15 * MINUTE), { now: NOW, compound: true })).toBe(
      "in 2h 15m",
    );
  });

  it("drops the compound remainder when it is zero", () => {
    expect(formatRelativeTime(ahead(2 * HOUR), { now: NOW, compound: true })).toBe("in 2h");
  });

  it("leaves buckets above hours alone under compound", () => {
    expect(formatRelativeTime(ago(3 * DAY + 4 * HOUR), { now: NOW, compound: true })).toBe(
      "3d ago",
    );
  });

  it("defaults 'now' to the current time", () => {
    expect(formatRelativeTime(new Date())).toBe("just now");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatRelativeTime("nope", { now: NOW })).toBe("");
  });
});

describe("formatRelativeDay", () => {
  it("names the recent buckets", () => {
    expect(formatRelativeDay("2026-06-08", NOW)).toBe("Today");
    expect(formatRelativeDay("2026-06-07", NOW)).toBe("Yesterday");
    expect(formatRelativeDay("2026-06-05", NOW)).toBe("3 days ago");
    expect(formatRelativeDay("2026-06-01", NOW)).toBe("Last week");
    expect(formatRelativeDay("2026-05-25", NOW)).toBe("2 weeks ago");
    expect(formatRelativeDay("2026-05-01", NOW)).toBe("Last month");
  });

  it("falls back to the plain day once the buckets run out", () => {
    expect(formatRelativeDay("2026-01-15", NOW)).toBe("2026-01-15");
  });

  it("uses UTC on both sides so the bucket never shifts with the reader", () => {
    const lateInTheDay = new Date("2026-06-08T23:00:00.000Z");
    expect(formatRelativeDay("2026-06-08", lateInTheDay)).toBe("Today");
  });

  it("returns an empty string for unparseable input", () => {
    expect(formatRelativeDay("nope", NOW)).toBe("");
  });
});

describe("injected date words", () => {
  const shouting: DateWords = {
    ...ENGLISH_DATE_WORDS,
    hours: (count) => `${count} HOURS`,
    ago: (time) => `${time} BACK`,
    monthName: (index) => `MONTH${index}`,
    lastWeek: () => "LAST WEEK",
    monthShortName: (index) => `M${index}`,
    monthDayYear: (day, month, year) => `${day}. ${month} ${year}`,
  };

  it("builds every relative form from the supplied words", () => {
    expect(formatRelativeTime(ago(3 * HOUR), { now: NOW, words: shouting })).toBe("3 HOURS BACK");
    expect(formatRelativeDay("2026-06-01", NOW, shouting)).toBe("LAST WEEK");
    expect(formatMonthYear("2026-03-01", shouting)).toBe("MONTH2 2026");
    expect(formatDayMonthYear("2026-03-01", shouting)).toBe("1 MONTH2 2026");
    expect(formatShortDay("2026-03-01", shouting)).toBe("M2 1");
    expect(formatShortDayYear("2026-03-01", shouting)).toBe("1. M2 2026");
  });
});

describe("todayUtc", () => {
  it("returns a calendar day in UTC", () => {
    expect(todayUtc()).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(todayUtc()).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe("duration constants", () => {
  it("are consistent", () => {
    expect(MINUTE_MS).toBe(60_000);
    expect(HOUR_MS).toBe(60 * MINUTE_MS);
    expect(DAY_MS).toBe(24 * HOUR_MS);
  });
});

describe("localDayDiff", () => {
  it("counts calendar days on the viewer's clock", () => {
    expect(localDayDiff(new Date(2026, 7, 15, 23, 30), new Date(2026, 7, 16, 0, 15))).toBe(1);
    expect(localDayDiff(new Date(2026, 7, 15, 0, 5), new Date(2026, 7, 15, 23, 55))).toBe(0);
    expect(localDayDiff(new Date(2026, 7, 16, 9), new Date(2026, 7, 15, 9))).toBe(-1);
  });

  it("keeps whole days across a daylight saving change", () => {
    expect(localDayDiff(new Date(2026, 2, 28, 12), new Date(2026, 2, 30, 12))).toBe(2);
    expect(localDayDiff(new Date(2026, 9, 24, 12), new Date(2026, 9, 26, 12))).toBe(2);
  });

  it("returns 0 for bad input", () => {
    expect(localDayDiff("nope", new Date())).toBe(0);
  });
});

describe("shiftUtcDay", () => {
  it("moves a day across month and year ends", () => {
    expect(shiftUtcDay("2026-01-31", 1)).toBe("2026-02-01");
    expect(shiftUtcDay("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("returns an empty string for bad input", () => {
    expect(shiftUtcDay("nope", 1)).toBe("");
  });
});

describe("formatTimeUtc", () => {
  it("formats the UTC hour and minute", () => {
    expect(formatTimeUtc("2026-03-05T07:04:59.999Z")).toBe("07:04");
    expect(formatTimeUtc(new Date(Date.UTC(2026, 0, 1, 23, 30)))).toBe("23:30");
  });

  it("returns an empty string for bad input", () => {
    expect(formatTimeUtc("nope")).toBe("");
  });
});

describe("utcDayDiff", () => {
  it("counts UTC calendar days between days and instants", () => {
    expect(utcDayDiff("2026-02-27", "2026-03-02")).toBe(3);
    expect(utcDayDiff("2026-03-02", "2026-02-27")).toBe(-3);
    expect(utcDayDiff("2026-03-01T23:59:00Z", "2026-03-02T00:01:00Z")).toBe(1);
    expect(utcDayDiff("2026-03-01T00:01:00Z", "2026-03-01T23:59:00Z")).toBe(0);
  });

  it("returns null for bad input", () => {
    expect(utcDayDiff("nope", "2026-03-01")).toBeNull();
    expect(utcDayDiff("2026-03-01", "nope")).toBeNull();
  });
});

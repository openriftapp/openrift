import { describe, expect, it } from "vitest";

import { googleCalendarSubscribeUrl, webcalUrl } from "./calendar-links";

const FEED_URL = "https://example.test/api/v1/calendar-feeds/abc_DEF-123.ics";

describe("calendar links", () => {
  it("swaps the scheme for webcal so calendar apps subscribe", () => {
    expect(webcalUrl(FEED_URL)).toBe("webcal://example.test/api/v1/calendar-feeds/abc_DEF-123.ics");
    expect(webcalUrl("http://localhost:5173/api/v1/calendar-feeds/t.ics")).toBe(
      "webcal://localhost:5173/api/v1/calendar-feeds/t.ics",
    );
  });

  it("hands Google Calendar the encoded webcal address", () => {
    expect(googleCalendarSubscribeUrl(FEED_URL)).toBe(
      "https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Fexample.test%2Fapi%2Fv1%2Fcalendar-feeds%2Fabc_DEF-123.ics",
    );
  });
});

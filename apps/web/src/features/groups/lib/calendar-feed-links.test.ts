import { describe, expect, it } from "vitest";

import { calendarFeedUrl } from "./calendar-feed-links";

describe("calendarFeedUrl", () => {
  it("points at the API feed for the token", () => {
    expect(calendarFeedUrl("https://example.test", "abc_DEF-123")).toBe(
      "https://example.test/api/v1/calendar-feeds/abc_DEF-123.ics",
    );
  });
});

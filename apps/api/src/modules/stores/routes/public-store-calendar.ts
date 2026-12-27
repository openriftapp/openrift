import { Hono } from "hono";

import { renderCalendar } from "../../../lib/icalendar.js";
import type { Variables } from "../../../types.js";
import { presentShopCalendarEvent } from "../../groups/lib/friend-group-calendar-presenters.js";

const FEED_PAST_DAYS = 30;

export const publicStoreCalendarRoute = new Hono<{ Variables: Variables }>().get(
  "/stores/:file{[a-z0-9-]+[.]ics}",
  async (c) => {
    const { storePages } = c.get("repos");
    const store = await storePages.getBySlug(c.req.param("file").slice(0, -".ics".length));
    if (store === undefined || store.isHidden) {
      return c.body(null, 404);
    }
    const rows = await storePages.listedEvents(store.id, FEED_PAST_DAYS);
    const location = store.isAddressHidden ? store.city : store.address;
    const body = renderCalendar({
      name: store.name,
      generatedAt: new Date(),
      events: rows.map((row) =>
        presentShopCalendarEvent({ ...row, storeName: store.name, location }),
      ),
    });
    return c.body(body, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "public, max-age=900",
      "X-Robots-Tag": "noindex",
    });
  },
);

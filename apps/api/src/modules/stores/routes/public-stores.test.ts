import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import { readJson } from "../../../test/read-json.js";
import type { Variables } from "../../../types.js";
import { publicStoreCalendarRoute } from "./public-store-calendar.js";
import { storesRouter } from "./public-stores.js";

const STORE = {
  id: "01a00000-0000-7000-8000-000000000001",
  slug: "bandle-cards",
  name: "Bandle Cards",
  address: "1 Yordle Lane, Hannover",
  city: "Hannover",
  country: "DE",
  latitude: 52.37,
  longitude: 9.73,
  website: null as string | null,
  orgId: null as string | null,
  isHidden: false,
  isAddressHidden: false,
};

const EVENT = {
  source: "playriftbound",
  externalId: "117000000000000001",
  name: "Summoner Skirmish",
  startAt: new Date("2026-12-28T17:30:00Z"),
  endAtEstimate: null,
  eventFormat: "CONSTRUCTED",
  entryFeeMinor: null,
  entryFeeCurrency: null,
  registeredCount: 3,
  capacity: 32,
};

const storePages = { getBySlug: vi.fn(), listedEvents: vi.fn(), pastEvents: vi.fn() };

const storeProfiles = { get: vi.fn() };
const storeGroups = { listForStore: vi.fn() };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("repos", { storePages, storeProfiles, storeGroups } as never);
  await next();
});
app.route("/api/v1", publicStoreCalendarRoute);
registerRouterForTest(app as never, storesRouter);

beforeEach(() => {
  storeProfiles.get.mockReset();
  storeGroups.listForStore.mockReset();
  storePages.getBySlug.mockReset().mockResolvedValue(STORE);
  storePages.listedEvents.mockReset().mockResolvedValue([EVENT]);
  storePages.pastEvents.mockReset().mockResolvedValue({ rows: [], total: 0 });
});

describe("GET /api/v1/stores/{slug}", () => {
  it("answers with the store, its events ahead and the first page of past ones", async () => {
    const res = await app.request("/api/v1/stores/bandle-cards");
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({
      store: { slug: "bandle-cards", address: "1 Yordle Lane, Hannover" },
      upcoming: [{ name: "Summoner Skirmish", startsAtLocal: "2026-12-28T18:30" }],
      past: { items: [], total: 0 },
    });
    expect(storePages.listedEvents).toHaveBeenCalledWith(STORE.id, 0);
    expect(storePages.pastEvents).toHaveBeenCalledWith(STORE.id, { limit: 10, offset: 0 });
  });

  it("adds what the store entered, and the groups it runs", async () => {
    storePages.getBySlug.mockResolvedValue({
      ...STORE,
      orgId: "org-1",
      website: "https://old.example/",
    });
    storeProfiles.get.mockResolvedValue({
      description: "Nexus Night every Monday",
      website: "https://bandle.example/",
      logoUrl: null,
      openingHours: null,
      hoursNote: null,
      links: ["https://discord.gg/bandle"],
    });
    storeGroups.listForStore.mockResolvedValue([
      {
        id: "g-1",
        slug: "hexgate",
        name: "Hexgate Playgroup",
        memberCount: 4,
        isOpen: true,
        pendingRequestCount: 2,
      },
    ]);
    const res = await app.request("/api/v1/stores/bandle-cards");
    expect(await readJson(res)).toMatchObject({
      store: { website: "https://bandle.example/" },
      profile: {
        description: "Nexus Night every Monday",
        links: ["https://discord.gg/bandle"],
        groups: [{ id: "g-1", name: "Hexgate Playgroup", memberCount: 4, isOpen: true }],
      },
    });
  });

  it("shows no profile once nobody manages the store any more", async () => {
    const res = await app.request("/api/v1/stores/bandle-cards");
    expect(await readJson(res)).toMatchObject({ profile: null });
    expect(storeProfiles.get).not.toHaveBeenCalled();
  });

  it("has no page for an unknown or hidden store", async () => {
    for (const row of [undefined, { ...STORE, isHidden: true }]) {
      storePages.getBySlug.mockResolvedValue(row);
      for (const path of ["", "/past-events?page=2", ".ics"]) {
        const res = await app.request(`/api/v1/stores/bandle-cards${path}`);
        expect(res.status).toBe(404);
      }
    }
    expect(storePages.listedEvents).not.toHaveBeenCalled();
  });

  it("pages the past events", async () => {
    const res = await app.request("/api/v1/stores/bandle-cards/past-events?page=3");
    expect(res.status).toBe(200);
    expect(storePages.pastEvents).toHaveBeenCalledWith(STORE.id, { limit: 10, offset: 20 });
  });
});

describe("GET /api/v1/stores/{slug}.ics", () => {
  it("serves the events as a public calendar at the store's address", async () => {
    const res = await app.request("/api/v1/stores/bandle-cards.ics");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=900");
    const body = await res.text();
    expect(body).toContain("X-WR-CALNAME:Bandle Cards");
    expect(body).toContain("UID:openrift-shop-event-playriftbound-117000000000000001");
    expect(body).toContain(String.raw`LOCATION:Bandle Cards\, 1 Yordle Lane\, Hannover`);
  });

  it("names only the town when the address is hidden", async () => {
    storePages.getBySlug.mockResolvedValue({ ...STORE, isAddressHidden: true });
    const res = await app.request("/api/v1/stores/bandle-cards.ics");
    const body = await res.text();
    expect(body).toContain(String.raw`LOCATION:Bandle Cards\, Hannover`);
    expect(body).not.toContain("Yordle");
  });
});

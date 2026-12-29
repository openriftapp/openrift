import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import type { Variables } from "../../../types.js";
import { publicStoreCardsRouter } from "./public-store-cards.js";

const STORE = { id: "store-1", slug: "hexgate", name: "Hexgate", orgId: "org-1", isHidden: false };

const storePages = { getBySlug: vi.fn() };
const storeAccounts = { get: vi.fn() };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", null);
  c.set("repos", { storePages, storeAccounts } as never);
  await next();
});
registerRouterForTest(app as never, publicStoreCardsRouter);

const load = () => app.request("/api/v1/stores/hexgate/card-lists");

beforeEach(() => {
  vi.resetAllMocks();
  storePages.getBySlug.mockResolvedValue(STORE);
});

describe("GET /api/v1/stores/{slug}/card-lists", () => {
  it("answers signed-out visitors, and must not be stored for others", async () => {
    const res = await load();
    expect(await res.json()).toMatchObject({ selling: null, buying: null });
    expect(res.headers.get("cache-control") ?? "").not.toContain("public");
  });

  it("knows no hidden or unclaimed store", async () => {
    storePages.getBySlug.mockResolvedValue({ ...STORE, isHidden: true });
    const hidden = await load();
    storePages.getBySlug.mockResolvedValue({ ...STORE, orgId: null });
    const unclaimed = await load();
    expect([hidden.status, unclaimed.status]).toEqual([404, 404]);
    expect(storeAccounts.get).not.toHaveBeenCalled();
  });
});

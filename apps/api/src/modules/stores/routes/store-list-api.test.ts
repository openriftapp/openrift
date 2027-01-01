import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import type { Variables } from "../../../types.js";

const syncSelling = vi.hoisted(() => vi.fn());
const syncBuying = vi.hoisted(() => vi.fn());
const readStoreLists = vi.hoisted(() => vi.fn());
vi.mock("../services/store-list-api.js", () => ({ syncSelling, syncBuying, readStoreLists }));

const { storeApiKeysRouter, storeListApiRouter } = await import("./store-list-api.js");

const USER = "user-1";
const ACCOUNT = { storeId: "store-1", userId: "account-1" };
const STORE = {
  id: "store-1",
  slug: "hexgate",
  name: "Hexgate",
  orgId: "org-1",
  managedSince: new Date("2020-01-01T00:00:00Z"),
  proPaidUntil: "2999-12-31",
};
const KEYS = "/api/v1/stores/hexgate/cards/api-keys";
const RESULT = { added: 1, changed: 0, removed: 0, held: 0, skipped: [] };

const storePages = { getBySlug: vi.fn(), getById: vi.fn() };
const organizations = { getMembership: vi.fn() };
const storeListSync = { accountOfUser: vi.fn() };
const storeAccounts = { get: vi.fn() };
const apiKeys = { listActiveForUser: vi.fn(), deleteForUser: vi.fn() };
const siteSettings = { getValue: vi.fn() };
const createApiKey = vi.fn();
const repos = { storePages, organizations, storeListSync, storeAccounts, apiKeys, siteSettings };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER } as never);
  c.set("repos", repos as never);
  c.set("auth", { api: { createApiKey } } as never);
  c.set("transact", ((run: (trx: unknown) => unknown) => run(repos)) as never);
  await next();
});
registerRouterForTest(app as never, { ...storeListApiRouter, ...prefixed(storeApiKeysRouter) });

/** Both routers name a `list`, `create` or `get`; one handler serves both under distinct keys. */
function prefixed(router: Record<string, unknown>): Record<string, never> {
  return Object.fromEntries(
    Object.entries(router).map(([name, procedure]) => [`keys-${name}`, procedure]),
  ) as Record<string, never>;
}

function send(method: string, path: string, body?: object) {
  return app.request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const row = (id: string) => ({
  id,
  name: "Till system",
  start: "orift_abc",
  permissions: '{"store":["lists"]}',
  createdAt: new Date("2027-01-01T10:00:00Z"),
  expiresAt: null,
  lastRequest: new Date("2027-01-02T10:00:00Z"),
});

const LINE = {
  card: "OGN-001",
  finish: "foil",
  language: "EN",
  condition: "near-mint",
  priceCents: 400,
  quantity: 2,
};

beforeEach(() => {
  vi.resetAllMocks();
  storePages.getBySlug.mockResolvedValue(STORE);
  storePages.getById.mockResolvedValue(STORE);
  organizations.getMembership.mockResolvedValue({ role: "owner" });
  storeListSync.accountOfUser.mockResolvedValue(ACCOUNT);
  storeAccounts.get.mockResolvedValue(ACCOUNT);
  apiKeys.listActiveForUser.mockResolvedValue([]);
  apiKeys.deleteForUser.mockResolvedValue(true);
  siteSettings.getValue.mockResolvedValue("2020-01-01");
  syncSelling.mockResolvedValue(RESULT);
  syncBuying.mockResolvedValue(RESULT);
});

describe("a store's lists through its key", () => {
  it("replaces a list with PUT and sets single lines with PATCH", async () => {
    const calls = [
      ["PUT", "selling", syncSelling, "all"],
      ["PATCH", "selling", syncSelling, "sent-lines"],
      ["PUT", "buying", syncBuying, "all"],
      ["PATCH", "buying", syncBuying, "sent-lines"],
    ] as const;
    for (const [method, list, sync, scope] of calls) {
      sync.mockClear();
      const res = await send(method, `/api/v1/store-lists/${list}`, { lines: [LINE] });
      expect(await res.json(), `${method} ${list}`).toEqual(RESULT);
      expect(sync).toHaveBeenCalledWith(
        expect.anything(),
        ACCOUNT,
        [expect.objectContaining({ card: "OGN-001", quantity: 2 })],
        scope,
      );
    }
  });

  it("refuses a caller that is no store's account, and a store without Store Pro", async () => {
    storeListSync.accountOfUser.mockResolvedValueOnce(undefined);
    const person = await send("GET", "/api/v1/store-lists");
    expect(person.status).toBe(403);

    storePages.getById.mockResolvedValue({ ...STORE, proPaidUntil: null });
    const lapsed = await send("PUT", "/api/v1/store-lists/selling", { lines: [LINE] });
    expect(lapsed.status).toBe(403);
    expect(readStoreLists).not.toHaveBeenCalled();
    expect(syncSelling).not.toHaveBeenCalled();
  });

  it("empties a list only when the call says so", async () => {
    for (const body of [{ lines: [] }, { lines: [LINE], empty: true }]) {
      const res = await send("PUT", "/api/v1/store-lists/selling", body);
      expect(res.status).toBe(400);
    }
    const patch = await send("PATCH", "/api/v1/store-lists/selling", { lines: [], empty: true });
    expect(patch.status).toBe(400);
    expect(syncSelling).not.toHaveBeenCalled();

    const emptied = await send("PUT", "/api/v1/store-lists/buying", { lines: [], empty: true });
    expect(emptied.status).toBe(200);
    expect(syncBuying).toHaveBeenCalledWith(expect.anything(), ACCOUNT, [], "all");
  });

  it("refuses a line that names no version", async () => {
    const bodies = [
      { lines: [{ ...LINE, finish: undefined }] },
      { lines: [{ ...LINE, card: undefined }] },
      { lines: [{ ...LINE, quantity: 501 }] },
    ];
    for (const body of bodies) {
      const res = await send("PUT", "/api/v1/store-lists/selling", body);
      expect(res.status).toBe(400);
    }
    const anyVersion = await send("PATCH", "/api/v1/store-lists/buying", {
      lines: [{ card: "OGN-001", anyVersion: true, priceCents: null, quantity: 0 }],
    });
    expect(anyVersion.status).toBe(200);
  });
});

describe("a store's keys", () => {
  it("are created for the store's account, with the store's permission only", async () => {
    createApiKey.mockResolvedValue({
      id: "key-1",
      key: "orift_plaintext",
      name: "Till system",
      start: "orift_abc",
      createdAt: new Date("2027-01-01T10:00:00Z"),
    });
    const res = await send("POST", KEYS, { name: " Till system " });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      token: "orift_plaintext",
      key: {
        id: "key-1",
        name: "Till system",
        start: "orift_abc",
        createdAt: "2027-01-01T10:00:00.000Z",
        lastUsedAt: null,
      },
    });
    expect(createApiKey).toHaveBeenCalledWith({
      body: {
        userId: ACCOUNT.userId,
        name: "Till system",
        permissions: { store: ["lists"] },
        rateLimitEnabled: false,
      },
    });
  });

  it("stop at two, and need Store Pro", async () => {
    apiKeys.listActiveForUser.mockResolvedValue([row("key-1"), row("key-2")]);
    const full = await send("POST", KEYS, { name: "Third" });
    expect(full.status).toBe(409);

    apiKeys.listActiveForUser.mockResolvedValue([]);
    storePages.getBySlug.mockResolvedValue({ ...STORE, proPaidUntil: null });
    const free = await send("POST", KEYS, { name: "Till system" });
    expect(free.status).toBe(403);
    expect(createApiKey).not.toHaveBeenCalled();
  });

  it("are listed and revoked by owners, and hidden from managers", async () => {
    apiKeys.listActiveForUser.mockResolvedValue([row("key-1")]);
    const listed = await send("GET", KEYS);
    expect(await listed.json()).toEqual({
      items: [
        {
          id: "key-1",
          name: "Till system",
          start: "orift_abc",
          createdAt: "2027-01-01T10:00:00.000Z",
          lastUsedAt: "2027-01-02T10:00:00.000Z",
        },
      ],
    });
    const revoked = await send("DELETE", `${KEYS}/key-1`);
    expect(revoked.status).toBe(204);
    expect(apiKeys.deleteForUser).toHaveBeenCalledWith("key-1", ACCOUNT.userId);

    apiKeys.deleteForUser.mockResolvedValue(false);
    const missing = await send("DELETE", `${KEYS}/key-9`);
    expect(missing.status).toBe(404);

    organizations.getMembership.mockResolvedValue({ role: "manager" });
    const answers = await Promise.all([
      send("GET", KEYS),
      send("POST", KEYS, { name: "Till system" }),
      send("DELETE", `${KEYS}/key-1`),
    ]);
    expect(answers.map((res) => res.status)).toEqual([403, 403, 403]);
  });
});

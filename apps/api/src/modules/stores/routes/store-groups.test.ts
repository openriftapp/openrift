import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import type { Variables } from "../../../types.js";
import { storeGroupsRouter } from "./store-groups.js";

const USER = "user-1";
const GROUP_ID = "01a00000-0000-7000-8000-0000000000a1";
const STORE = { id: "store-1", slug: "bandle-cards", name: "Bandle Cards", orgId: "org-1" };
const GROUP = { id: GROUP_ID, slug: "hexgate", name: "Hexgate", storeId: STORE.id, isOpen: false };
const BASE = "/api/v1/stores/bandle-cards";

const storePages = { getBySlug: vi.fn() };
const organizations = { getMembership: vi.fn() };
const storeGroups = { create: vi.fn(), acceptOffer: vi.fn(), deleteOffer: vi.fn() };
const friendGroups = {
  getById: vi.fn(),
  getBySlug: vi.fn(),
  getMembership: vi.fn(),
  createInvite: vi.fn(),
  deleteInvite: vi.fn(),
  addMember: vi.fn(),
};
const services = { notifyAdminsOfGroupJoinRequest: vi.fn() };
const repos = { storePages, organizations, storeGroups, friendGroups };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER } as never);
  c.set("repos", repos as never);
  c.set("services", services as never);
  c.set("config", {} as never);
  c.set("transact", ((run: (trx: unknown) => unknown) => run(repos)) as never);
  await next();
});
registerRouterForTest(app as never, storeGroupsRouter);

function send(method: string, path: string, body?: object) {
  return app.request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  storePages.getBySlug.mockResolvedValue({ ...STORE, isHidden: false });
  organizations.getMembership.mockResolvedValue({ role: "owner" });
  friendGroups.getById.mockResolvedValue(GROUP);
});

describe("an offered group", () => {
  it("is taken over by the store's owners, not by its managers", async () => {
    const path = `${BASE}/group-offers/${GROUP_ID}`;
    storeGroups.acceptOffer.mockResolvedValue(GROUP);
    const accepted = await send("POST", path);
    expect(await accepted.json()).toEqual({ groupSlug: "hexgate" });

    organizations.getMembership.mockResolvedValue({ role: "manager" });
    const refused = await send("POST", path);
    expect(refused.status).toBe(403);
    expect(storeGroups.acceptOffer).toHaveBeenCalledTimes(1);
  });
});

describe("a new group", () => {
  it("takes the store's name as its address, with a suffix when that is taken", async () => {
    storeGroups.create.mockImplementation((_store, values) => Promise.resolve(values));
    await send("POST", `${BASE}/groups`, { name: "Bandle Cards", isOpen: true });
    friendGroups.getBySlug.mockResolvedValue(GROUP);
    await send("POST", `${BASE}/groups`, { name: "Bandle Cards", isOpen: true });
    const slugs = storeGroups.create.mock.calls.map((call) => call[1].slug);
    expect(slugs).toEqual(["bandle-cards", expect.stringMatching(/^bandle-cards-[0-9a-f]{8}$/u)]);
  });

  it("is opened to everyone only by the store's owners", async () => {
    organizations.getMembership.mockResolvedValue({ role: "manager" });
    storeGroups.create.mockImplementation((_store, values) => Promise.resolve(values));
    const open = await send("POST", `${BASE}/groups`, { name: "Hexgate", isOpen: true });
    const closed = await send("POST", `${BASE}/groups`, { name: "Hexgate", isOpen: false });
    expect([open.status, closed.status]).toEqual([403, 200]);
  });

  it("finds an address for a name without Latin letters", async () => {
    storeGroups.create.mockImplementation((_store, values) => Promise.resolve(values));
    await send("POST", `${BASE}/groups`, { name: "\u5361\u724C\u5E97", isOpen: false });
    expect(storeGroups.create.mock.calls[0]?.[1].slug).toMatch(/^[a-z0-9][a-z0-9-]{2,29}$/u);
  });
});

describe("joining from the store page", () => {
  const path = `${BASE}/groups/${GROUP_ID}/join`;

  it("adds the player at once to an open group", async () => {
    friendGroups.getById.mockResolvedValue({ ...GROUP, isOpen: true });
    const res = await send("POST", path);
    expect(await res.json()).toEqual({ hasJoined: true });
    expect(friendGroups.addMember).toHaveBeenCalledWith(GROUP_ID, USER, "member");
  });

  it("sends a request to any other group", async () => {
    friendGroups.createInvite.mockResolvedValue(true);
    const res = await send("POST", path);
    expect(await res.json()).toEqual({ hasJoined: false });
    expect(friendGroups.addMember).not.toHaveBeenCalled();
    expect(services.notifyAdminsOfGroupJoinRequest).toHaveBeenCalledOnce();
  });

  it("does not find a group the store does not run", async () => {
    friendGroups.getById.mockResolvedValue({ ...GROUP, storeId: null, isOpen: true });
    const res = await send("POST", path);
    expect(res.status).toBe(404);
  });
});

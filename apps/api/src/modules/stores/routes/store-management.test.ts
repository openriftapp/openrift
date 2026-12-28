import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import type { Variables } from "../../../types.js";
import { storeManagementRouter } from "./store-management.js";

const USER = "user-1";
const GROUP_ID = "01a00000-0000-7000-8000-0000000000a1";
const STORE = {
  id: "01a00000-0000-7000-8000-000000000001",
  slug: "bandle-cards",
  name: "Bandle Cards",
  website: null,
  orgId: "org-1" as string | null,
  isHidden: false,
};
const PROFILE = {
  description: "  ",
  website: null,
  openingHours: null,
  hoursNote: null,
  links: [] as string[],
};

const storePages = { getBySlug: vi.fn(), isOnPlatform: vi.fn() };
const organizations = { getMembership: vi.fn() };
const storeProfiles = {
  namesOfOrganization: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  addGroup: vi.fn(),
  listGroups: vi.fn(),
};
const storeClaims = {
  lockUser: vi.fn(),
  pendingByUser: vi.fn(),
  holdStore: vi.fn(),
  insert: vi.fn(),
};
const userPreferences = { getEmailNotificationContext: vi.fn() };
const friendGroups = {
  listGroupsForUser: vi.fn(),
  getMembership: vi.fn(),
  getById: vi.fn(),
  createInvite: vi.fn(),
};
const services = { notifyAdminsOfStoreClaim: vi.fn(), notifyAdminsOfGroupJoinRequest: vi.fn() };
const repos = {
  storePages,
  organizations,
  storeProfiles,
  storeClaims,
  userPreferences,
  friendGroups,
};

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER } as never);
  c.set("repos", repos as never);
  c.set("services", services as never);
  c.set("config", {} as never);
  c.set("transact", ((run: (trx: unknown) => unknown) => run(repos)) as never);
  await next();
});
registerRouterForTest(app as never, storeManagementRouter);

function send(method: string, path: string, body?: object) {
  return app.request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  storePages.getBySlug.mockResolvedValue(STORE);
  organizations.getMembership.mockResolvedValue({ role: "manager" });
  storeClaims.pendingByUser.mockResolvedValue([]);
  storeClaims.holdStore.mockResolvedValue(true);
  userPreferences.getEmailNotificationContext.mockResolvedValue({ emailVerified: true });
});

describe("claiming a store", () => {
  const claimStatus = async () => {
    const res = await send("POST", "/api/v1/store-claims", {
      storeSlug: "bandle-cards",
      message: "I own it",
    });
    return res.status;
  };

  it("files the claim and tells the admins", async () => {
    storePages.getBySlug.mockResolvedValue({ ...STORE, orgId: null });
    expect(await claimStatus()).toBe(204);
    expect(storeClaims.insert).toHaveBeenCalledWith({
      userId: USER,
      message: "I own it",
      storeId: STORE.id,
    });
    expect(services.notifyAdminsOfStoreClaim).toHaveBeenCalledTimes(1);
  });

  it("refuses a managed store, a second claim, an unconfirmed account and too many claims", async () => {
    expect(await claimStatus()).toBe(409);

    storePages.getBySlug.mockResolvedValue({ ...STORE, orgId: null });
    storeClaims.pendingByUser.mockResolvedValue([{ storeId: STORE.id }]);
    expect(await claimStatus()).toBe(409);

    storeClaims.pendingByUser.mockResolvedValue(
      Array.from({ length: 10 }, () => ({ storeId: null })),
    );
    expect(await claimStatus()).toBe(429);

    userPreferences.getEmailNotificationContext.mockResolvedValue({ emailVerified: false });
    expect(await claimStatus()).toBe(403);
    expect(storeClaims.insert).not.toHaveBeenCalled();
  });
});

describe("editing a store page", () => {
  it("saves for a manager, with blank text as none", async () => {
    const res = await send("PUT", "/api/v1/stores/bandle-cards/profile", PROFILE);
    expect(res.status).toBe(204);
    expect(storeProfiles.save).toHaveBeenCalledWith(STORE.id, { ...PROFILE, description: null });
  });

  it("is closed to judges, strangers and unclaimed stores", async () => {
    for (const membership of [{ role: "judge" }, undefined]) {
      organizations.getMembership.mockResolvedValue(membership);
      const res = await send("PUT", "/api/v1/stores/bandle-cards/profile", PROFILE);
      expect(res.status).toBe(404);
    }
    storePages.getBySlug.mockResolvedValue({ ...STORE, orgId: null });
    const res = await send("PUT", "/api/v1/stores/bandle-cards/profile", PROFILE);
    expect(res.status).toBe(404);
    expect(storeProfiles.save).not.toHaveBeenCalled();
  });

  it("refuses links that are not https", async () => {
    const res = await send("PUT", "/api/v1/stores/bandle-cards/profile", {
      ...PROFILE,
      links: ["http://discord.gg/bandle"],
    });
    expect(res.status).toBe(400);
  });
});

describe("player groups", () => {
  it("names a group to other managers only once its owner agreed", async () => {
    storePages.isOnPlatform.mockResolvedValue(true);
    storeProfiles.namesOfOrganization.mockResolvedValue([
      { id: STORE.id, name: "Bandle Cards" },
      { id: "other", name: "Bandle Cards Zaun" },
    ]);
    friendGroups.listGroupsForUser.mockResolvedValue([
      { id: "joined", name: "Hexgate", viewerRole: "member" },
    ]);
    storeProfiles.listGroups.mockResolvedValue([
      { id: "joined", name: "Hexgate", isConfirmed: false },
      { id: "agreed", name: "Zaun Regulars", isConfirmed: true },
      { id: "private", name: "Secret Club", isConfirmed: false },
    ]);
    const res = await send("GET", "/api/v1/stores/bandle-cards/profile");
    const body = await res.text();
    expect(body).toContain("Hexgate");
    expect(body).toContain("Zaun Regulars");
    expect(body).not.toContain("Secret Club");
    expect(JSON.parse(body)).toMatchObject({
      organizationId: "org-1",
      otherStores: ["Bandle Cards Zaun"],
    });
  });

  it("shows a group at once only when the person adding it owns it", async () => {
    friendGroups.getMembership.mockResolvedValue({ role: "owner" });
    await send("POST", "/api/v1/stores/bandle-cards/groups", { groupId: GROUP_ID });
    friendGroups.getMembership.mockResolvedValue({ role: "admin" });
    await send("POST", "/api/v1/stores/bandle-cards/groups", { groupId: GROUP_ID });
    expect(storeProfiles.addGroup.mock.calls.map((call) => call[2])).toEqual([true, false]);

    friendGroups.getMembership.mockResolvedValue(undefined);
    const res = await send("POST", "/api/v1/stores/bandle-cards/groups", { groupId: GROUP_ID });
    expect(res.status).toBe(404);
  });

  it("takes join requests only for a group the page shows", async () => {
    const path = `/api/v1/stores/bandle-cards/groups/${GROUP_ID}/join`;
    storeProfiles.listGroups.mockResolvedValue([{ id: GROUP_ID, isConfirmed: false }]);
    const refused = await send("POST", path);
    expect(refused.status).toBe(404);

    storeProfiles.listGroups.mockResolvedValue([{ id: GROUP_ID, isConfirmed: true }]);
    friendGroups.getById.mockResolvedValue({ id: GROUP_ID, slug: "hexgate", name: "Hexgate" });
    friendGroups.createInvite.mockResolvedValue(true);
    const accepted = await send("POST", path);
    expect(accepted.status).toBe(202);
    expect(friendGroups.createInvite).toHaveBeenCalledWith(GROUP_ID, USER, "request");
  });
});

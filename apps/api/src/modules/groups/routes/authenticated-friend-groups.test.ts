import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { AppError } from "../../../errors.js";
import { registerRouterForTest } from "../../../test/mount-router.js";
import { readJson } from "../../../test/read-json.js";
import type { Variables } from "../../../types.js";
import { friendGroupsRouter } from "./authenticated-friend-groups.js";

const USER_ID = "a0000000-0001-4000-a000-000000000001";
const OTHER_ID = "a0000000-0002-4000-a000-000000000001";
const GROUP_ID = "00000000-0000-4000-a000-000000000001";
const LIST_ID = "00000000-0000-4000-a000-000000000010";
const COLLECTION_ID = "00000000-0000-4000-a000-000000000020";

const now = new Date("2026-05-19T00:00:00Z");

const group = {
  id: GROUP_ID,
  slug: "playgroup",
  name: "Tuesday Crew",
  description: null,
  bannerUrl: null,
  bannerPosition: 50,
  bannerUploadedBy: null,
  bannerUploadedAt: null,
  code: "ABCDEFGHIJKL",
  storeId: null as string | null,
  isOpen: false,
  codeRotatedAt: now,
  createdAt: now,
  updatedAt: now,
};

const ownerMembership = {
  groupId: GROUP_ID,
  userId: USER_ID,
  role: "owner" as const,
  joinedAt: now,
  isAutoAcceptingOffers: true,
  isAutoAcceptingRequests: true,
  isStoreStaff: false,
  roleWithoutStore: null,
};

const enrichedOwner = {
  ...ownerMembership,
  userName: "Test Owner",
  userEmail: "owner@example.com",
  userImage: null,
};

const memberMembership = { ...ownerMembership, role: "member" as const };

const notifyStoreOfGroupOffer = vi.fn();

function makeApp(overrides: {
  friendGroups?: Record<string, unknown>;
  friendGroupMatches?: Record<string, unknown>;
  lists?: Record<string, unknown>;
  collections?: Record<string, unknown>;
  copies?: Record<string, unknown>;
  marketplace?: Record<string, unknown>;
  userPreferences?: Record<string, unknown>;
  cardTrades?: Record<string, unknown>;
  printingImages?: Record<string, unknown>;
  storeGroups?: Record<string, unknown>;
  storePages?: Record<string, unknown>;
  storeRequests?: Record<string, unknown>;
  user?: { id: string };
}) {
  const friendGroups = {
    getById: vi.fn(),
    getBySlug: vi.fn(),
    // Viewer-facing routes use the alias-aware lookup; tests stub getBySlug,
    // so the default delegates at call time to whatever getBySlug resolves.
    getBySlugOrPrevious: vi.fn((slug: string) => friendGroups.getBySlug(slug)),
    getByCode: vi.fn(),
    createWithOwner: vi.fn(),
    update: vi.fn(),
    deleteById: vi.fn(() => Promise.resolve(true)),
    setCode: vi.fn(),
    getMembership: vi.fn(),
    listMembers: vi.fn(() => Promise.resolve([])),
    listGroupsForUser: vi.fn(() => Promise.resolve([])),
    addMember: vi.fn(),
    removeMember: vi.fn(),
    updateRole: vi.fn(),
    getRevealedContactsForMembers: vi.fn(() => Promise.resolve(new Map())),
    setRevealedContacts: vi.fn(),
    transferOwnership: vi.fn(),
    getInvite: vi.fn(),
    listOwnRequestsForUser: vi.fn(() => Promise.resolve([])),
    listRequestsForGroup: vi.fn(() => Promise.resolve([])),
    pendingRequestsCountForUser: vi.fn(() => Promise.resolve(0)),
    createInvite: vi.fn(),
    deleteInvite: vi.fn(),
    listSharesForGroup: vi.fn(() => Promise.resolve([])),
    listShareableForUserInGroup: vi.fn(() => Promise.resolve([])),
    listGroupsSharingList: vi.fn(() => Promise.resolve([])),
    share: vi.fn(),
    unshare: vi.fn(),
    collectionSharesForGroup: vi.fn(() => Promise.resolve([])),
    collectionShareableForUserInGroup: vi.fn(() => Promise.resolve([])),
    groupsSharingCollection: vi.fn(() => Promise.resolve([])),
    shareCollection: vi.fn(),
    unshareCollection: vi.fn(),
    getSharedCollection: vi.fn(),
    viewerCanReadCollection: vi.fn(),
    collectionsBundleForViewer: vi.fn(() => Promise.resolve([])),
    ...overrides.friendGroups,
  };
  const storeGroups = {
    storeOf: vi.fn(() => Promise.resolve(undefined)),
    offeredTo: vi.fn(() => Promise.resolve(undefined)),
    offer: vi.fn(),
    ...overrides.storeGroups,
  };
  const friendGroupMatches = {
    othersHaveYourWants: vi.fn(() => Promise.resolve([])),
    othersWantYourHaves: vi.fn(() => Promise.resolve([])),
    ...overrides.friendGroupMatches,
  };
  const lists = {
    getByIdForUser: vi.fn(),
    ...overrides.lists,
  };
  const collections = {
    getAccessForUser: vi.fn(),
    ...overrides.collections,
  };
  const copies = {
    listForCollection: vi.fn(() => Promise.resolve([])),
    coverPrintingsAcross: vi.fn(() => Promise.resolve([])),
    ...overrides.copies,
  };
  const marketplace = {
    singleCollectionValue: vi.fn(() => Promise.resolve(undefined)),
    ...overrides.marketplace,
  };
  const userPreferences = {
    getByUserId: vi.fn(() => Promise.resolve(undefined)),
    ...overrides.userPreferences,
  };
  const cardTrades = {
    countCompletedCardsInGroup: vi.fn(() => Promise.resolve(0)),
    countTradedCardsWithViewerInGroup: vi.fn(() => Promise.resolve(new Map())),
    ...overrides.cardTrades,
  };

  const printingImages = {
    landscapeImageIds: vi.fn(() => Promise.resolve(new Set<string>())),
    ...overrides.printingImages,
  };

  const notifyAdminsOfGroupJoinRequest = vi.fn(() => Promise.resolve());
  const notifyMemberOfGroupApproval = vi.fn(() => Promise.resolve());

  const app = new Hono<{ Variables: Variables }>();
  app.use("*", async (c, next) => {
    const repos = {
      friendGroups,
      friendGroupMatches,
      storeGroups,
      storePages: overrides.storePages,
      storeRequests: overrides.storeRequests,
      storeProfiles: { get: vi.fn(() => Promise.resolve(undefined)) },
      lists,
      collections,
      copies,
      marketplace,
      userPreferences,
      cardTrades,
      printingImages,
    };
    c.set("user", (overrides.user ?? { id: USER_ID }) as never);
    c.set("repos", repos as never);
    c.set("services", {
      notifyAdminsOfGroupJoinRequest,
      notifyMemberOfGroupApproval,
      notifyStoreOfGroupOffer,
    } as never);
    c.set("transact", (async (fn: (r: typeof repos) => unknown) => fn(repos)) as never);
    await next();
  });
  registerRouterForTest(app as never, friendGroupsRouter);
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json({ error: err.message, code: err.code }, err.status as 400);
    }
    throw err;
  });

  return {
    app,
    friendGroups,
    friendGroupMatches,
    lists,
    collections,
    copies,
    marketplace,
    userPreferences,
    notifyAdminsOfGroupJoinRequest,
    notifyMemberOfGroupApproval,
  };
}

describe("friend-groups route", () => {
  it("GET / returns groups with public-shaped member previews", async () => {
    const { app } = makeApp({
      friendGroups: {
        listGroupsForUser: vi.fn(() =>
          Promise.resolve([
            {
              ...group,
              viewerRole: "owner",
              memberCount: 2,
              pendingRequestCount: 1,
              sharedListCount: 3,
              memberPreviews: [
                {
                  userId: USER_ID,
                  userName: "Owner",
                  userEmail: "owner@example.com",
                  userImage: null,
                },
              ],
              recentTradedCardCount: 4,
              tradedCardCount: 19,
              storeName: null,
            },
          ]),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      items: {
        sharedListCount: number;
        memberPreviews: { userId: string; gravatarHash: string; userEmail?: string }[];
      }[];
      outgoingRequests: unknown[];
    };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.sharedListCount).toBe(3);
    expect(body.items[0]!.memberPreviews).toHaveLength(1);
    expect(body.items[0]!.memberPreviews[0]!.userId).toBe(USER_ID);
    expect(body.items[0]!.memberPreviews[0]!.gravatarHash).toBeTruthy();
    expect(body.items[0]!.memberPreviews[0]!.userEmail).toBeUndefined();
    expect(body.outgoingRequests).toHaveLength(0);
  });

  it("GET / surfaces the viewer's own pending join requests in outgoingRequests", async () => {
    const { app } = makeApp({
      friendGroups: {
        listOwnRequestsForUser: vi.fn(() =>
          Promise.resolve([
            {
              id: "req-1",
              groupId: GROUP_ID,
              userId: USER_ID,
              direction: "request",
              createdAt: now,
              groupName: "Allerlei Spielerei",
              groupSlug: "allerlei-spielerei-hannover",
              memberCount: 4,
            },
          ]),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      outgoingRequests: { id: string; groupSlug: string; groupName: string }[];
    };
    expect(body.outgoingRequests).toEqual([
      {
        id: "req-1",
        groupId: GROUP_ID,
        groupSlug: "allerlei-spielerei-hannover",
        groupName: "Allerlei Spielerei",
        createdAt: now.toISOString(),
        memberCount: 4,
      },
    ]);
  });

  it("POST / creates a group", async () => {
    const created = vi.fn(() => Promise.resolve(group));
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(undefined)),
        createWithOwner: created,
      },
    });
    const res = await app.request("/api/v1/friend-groups", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "playgroup", name: "Tuesday Crew", generateCode: true }),
    });
    expect(res.status).toBe(201);
    expect(created).toHaveBeenCalledOnce();
  });

  it("POST / rejects a duplicate slug with 409", async () => {
    const { app } = makeApp({
      friendGroups: { getBySlug: vi.fn(() => Promise.resolve(group)) },
    });
    const res = await app.request("/api/v1/friend-groups", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "playgroup", name: "Tuesday Crew" }),
    });
    expect(res.status).toBe(409);
  });

  it("POST / answers 409 when a concurrent create takes the slug after the check", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(undefined)),
        createWithOwner: vi.fn(() =>
          Promise.reject(
            Object.assign(new Error("duplicate"), {
              code: "23505",
              constraint_name: "uq_friend_groups_slug",
            }),
          ),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "playgroup", name: "Tuesday Crew" }),
    });
    expect(res.status).toBe(409);
  });

  it("POST / rejects a reserved slug with 400", async () => {
    const { app } = makeApp({});
    const res = await app.request("/api/v1/friend-groups", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "admin", name: "Reserved" }),
    });
    expect(res.status).toBe(400);
  });

  it("POST /join queues a request and emails the group's admins", async () => {
    const createInvite = vi.fn(() => Promise.resolve(true));
    const { app, notifyAdminsOfGroupJoinRequest } = makeApp({
      friendGroups: {
        getByCode: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
        createInvite,
      },
    });
    const res = await app.request("/api/v1/friend-groups/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "ABCDEFGHIJKL" }),
    });
    expect(res.status).toBe(202);
    expect(createInvite).toHaveBeenCalledWith(GROUP_ID, USER_ID, "request");
    expect(notifyAdminsOfGroupJoinRequest).toHaveBeenCalledWith(expect.anything(), {
      groupId: GROUP_ID,
      groupSlug: "playgroup",
      groupName: "Tuesday Crew",
      requesterUserId: USER_ID,
    });
  });

  it("POST /join answers without waiting for the admin email to go out", async () => {
    const { app, notifyAdminsOfGroupJoinRequest } = makeApp({
      friendGroups: {
        getByCode: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
        createInvite: vi.fn(() => Promise.resolve(true)),
      },
    });
    notifyAdminsOfGroupJoinRequest.mockReturnValue(Promise.withResolvers<void>().promise);

    const res = await app.request("/api/v1/friend-groups/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "ABCDEFGHIJKL" }),
    });

    expect(res.status).toBe(202);
    expect(notifyAdminsOfGroupJoinRequest).toHaveBeenCalledTimes(1);
  });

  it("POST /join re-sent for an existing request emails nobody again", async () => {
    const { app, notifyAdminsOfGroupJoinRequest } = makeApp({
      friendGroups: {
        getByCode: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
        createInvite: vi.fn(() => Promise.resolve(false)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "ABCDEFGHIJKL" }),
    });
    expect(res.status).toBe(202);
    expect(notifyAdminsOfGroupJoinRequest).not.toHaveBeenCalled();
  });

  it("POST accept adds the member and welcomes them by email", async () => {
    const addMember = vi.fn();
    const deleteInvite = vi.fn();
    const { app, notifyMemberOfGroupApproval } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getInvite: vi.fn(() => Promise.resolve({ groupId: GROUP_ID, userId: "joiner-1" })),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        addMember,
        deleteInvite,
      },
    });

    const res = await app.request("/api/v1/friend-groups/playgroup/invites/joiner-1/accept", {
      method: "POST",
    });

    expect(res.status).toBe(204);
    expect(addMember).toHaveBeenCalledWith(GROUP_ID, "joiner-1", "member");
    expect(deleteInvite).toHaveBeenCalledWith(GROUP_ID, "joiner-1");
    expect(notifyMemberOfGroupApproval).toHaveBeenCalledWith(expect.anything(), {
      groupId: GROUP_ID,
      groupSlug: "playgroup",
      groupName: "Tuesday Crew",
      memberUserId: "joiner-1",
    });
  });

  it("POST accept answers without waiting for the welcome email to go out", async () => {
    const { app, notifyMemberOfGroupApproval } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getInvite: vi.fn(() => Promise.resolve({ groupId: GROUP_ID, userId: "joiner-1" })),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        addMember: vi.fn(),
        deleteInvite: vi.fn(),
      },
    });
    notifyMemberOfGroupApproval.mockReturnValue(Promise.withResolvers<void>().promise);

    const res = await app.request("/api/v1/friend-groups/playgroup/invites/joiner-1/accept", {
      method: "POST",
    });

    expect(res.status).toBe(204);
    expect(notifyMemberOfGroupApproval).toHaveBeenCalledTimes(1);
  });

  it("POST accept by a non-admin is rejected and welcomes nobody", async () => {
    const { app, notifyMemberOfGroupApproval } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getInvite: vi.fn(() => Promise.resolve({ groupId: GROUP_ID, userId: "joiner-1" })),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
    });

    const res = await app.request("/api/v1/friend-groups/playgroup/invites/joiner-1/accept", {
      method: "POST",
    });

    expect(res.status).toBe(403);
    expect(notifyMemberOfGroupApproval).not.toHaveBeenCalled();
  });

  it("POST /join rejects existing members with 409", async () => {
    const { app } = makeApp({
      friendGroups: {
        getByCode: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "ABCDEFGHIJKL" }),
    });
    expect(res.status).toBe(409);
  });

  it("GET /{slug} returns the pending stub when the viewer has a request queued", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
        getInvite: vi.fn(() =>
          Promise.resolve({
            id: "inv",
            groupId: GROUP_ID,
            userId: USER_ID,
            direction: "request",
            createdAt: now,
          }),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as { viewerStatus: string; members: unknown[] };
    expect(body.viewerStatus).toBe("pending");
    expect(body.members).toEqual([]);
  });

  it("GET /{slug} returns 404 for non-members without a pending request", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
        getInvite: vi.fn(() => Promise.resolve(undefined)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(404);
  });

  it("GET /{slug} returns full detail for members and includes pendingRequests for admins", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        getInvite: vi.fn(() => Promise.resolve(undefined)),
        listMembers: vi.fn(() => Promise.resolve([enrichedOwner])),
        listSharesForGroup: vi.fn(() => Promise.resolve([])),
        listRequestsForGroup: vi.fn(() =>
          Promise.resolve([
            {
              id: "req",
              userId: OTHER_ID,
              groupId: GROUP_ID,
              direction: "request",
              createdAt: now,
              userName: "Pending",
              userEmail: "pending@example.com",
              userImage: null,
            },
          ]),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      viewerRole: string;
      members: unknown[];
      pendingRequests: unknown[];
    };
    expect(body.viewerRole).toBe("owner");
    expect(body.members).toHaveLength(1);
    expect(body.pendingRequests).toHaveLength(1);
  });

  it("GET /{slug} carries the group and per-member lifetime cards-traded counts", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        getInvite: vi.fn(() => Promise.resolve(undefined)),
        listMembers: vi.fn(() => Promise.resolve([enrichedOwner])),
      },
      cardTrades: {
        countCompletedCardsInGroup: vi.fn(() => Promise.resolve(128)),
        countTradedCardsWithViewerInGroup: vi.fn(() => Promise.resolve(new Map([[USER_ID, 90]]))),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      cardsTradedCount: number;
      cardsTradedByMember: Record<string, number>;
    };
    expect(body.cardsTradedCount).toBe(128);
    expect(body.cardsTradedByMember).toEqual({ [USER_ID]: 90 });
  });

  it("GET /{slug} attaches batched cover printings to collection shares", async () => {
    const PRINTING_ID = "00000000-0000-4000-a000-000000000030";
    const IMAGE_ID = "00000000-0000-4000-a000-000000000031";
    const coverPrintingsAcross = vi.fn(() =>
      Promise.resolve([
        { collectionId: COLLECTION_ID, printingId: PRINTING_ID, imageId: IMAGE_ID },
      ]),
    );
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        getInvite: vi.fn(() => Promise.resolve(undefined)),
        listMembers: vi.fn(() => Promise.resolve([enrichedOwner])),
        collectionSharesForGroup: vi.fn(() =>
          Promise.resolve([
            {
              groupId: GROUP_ID,
              collectionId: COLLECTION_ID,
              userId: USER_ID,
              sharedAt: now,
              collectionName: "Trade Binder",
              collectionSortOrder: 0,
              userName: "Test Owner",
              copyCount: 42,
            },
          ]),
        ),
      },
      copies: { coverPrintingsAcross },
      printingImages: { landscapeImageIds: vi.fn(() => Promise.resolve(new Set([IMAGE_ID]))) },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      collectionShares: { collectionId: string; coverPrintings: unknown[] }[];
    };
    expect(coverPrintingsAcross).toHaveBeenCalledWith([COLLECTION_ID], 4);
    expect(body.collectionShares[0]!.coverPrintings).toEqual([
      { printingId: PRINTING_ID, imageId: IMAGE_ID, landscape: true },
    ]);
  });

  it("GET /{slug} expands rule-based shares so their entryCount is the real size", async () => {
    const ruledShare = {
      groupId: GROUP_ID,
      listId: LIST_ID,
      userId: USER_ID,
      sharedAt: now,
      listName: "More than 2 PS",
      listIntent: "trade",
      listKind: "copy",
      entryCount: 0,
      hasRule: true,
      userName: "Test Owner",
    };
    const manualShare = {
      ...ruledShare,
      listId: "00000000-0000-4000-a000-000000000011",
      listName: "Fixed picks",
      entryCount: 4,
      hasRule: false,
    };
    const expandedCounts = vi.fn(() => Promise.resolve(new Map([[LIST_ID, 3]])));
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        getInvite: vi.fn(() => Promise.resolve(undefined)),
        listMembers: vi.fn(() => Promise.resolve([enrichedOwner])),
        listSharesForGroup: vi.fn(() => Promise.resolve([ruledShare, manualShare])),
      },
      lists: { expandedCounts },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as { shares: { listId: string; entryCount: number }[] };
    const byId = new Map(body.shares.map((s) => [s.listId, s.entryCount]));
    expect(byId.get(LIST_ID)).toBe(3);
    expect(byId.get(manualShare.listId)).toBe(4);
    expect(expandedCounts).toHaveBeenCalledTimes(1);
    expect(expandedCounts).toHaveBeenCalledWith([LIST_ID]);
  });

  it("GET /{slug}/members/{userId} expands rule-based shares so their entryCount is the real size", async () => {
    const enrichedMember = {
      groupId: GROUP_ID,
      userId: OTHER_ID,
      role: "member" as const,
      joinedAt: now,
      isAutoAcceptingOffers: true,
      isAutoAcceptingRequests: true,
      isStoreStaff: false,
      roleWithoutStore: null,
      userName: "Other Member",
      userEmail: "other@example.com",
      userImage: null,
    };
    const ruledShare = {
      groupId: GROUP_ID,
      listId: LIST_ID,
      userId: OTHER_ID,
      sharedAt: now,
      listName: "More than 2 PS",
      listIntent: "trade",
      listKind: "copy",
      entryCount: 0,
      hasRule: true,
      userName: "Other Member",
    };
    const manualShare = {
      ...ruledShare,
      listId: "00000000-0000-4000-a000-000000000011",
      listName: "Fixed picks",
      entryCount: 4,
      hasRule: false,
    };
    const expandedCounts = vi.fn(() => Promise.resolve(new Map([[LIST_ID, 3]])));
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        listMembers: vi.fn(() => Promise.resolve([enrichedOwner, enrichedMember])),
        listSharesForGroup: vi.fn(() => Promise.resolve([ruledShare, manualShare])),
      },
      lists: { expandedCounts },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/members/${OTHER_ID}`);
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as { shares: { listId: string; entryCount: number }[] };
    const byId = new Map(body.shares.map((s) => [s.listId, s.entryCount]));
    expect(byId.get(LIST_ID)).toBe(3);
    expect(byId.get(manualShare.listId)).toBe(4);
    expect(expandedCounts).toHaveBeenCalledTimes(1);
    expect(expandedCounts).toHaveBeenCalledWith([LIST_ID]);
  });

  it("GET /{slug}/shareable-lists expands rule-based lists so their entryCount is the real size", async () => {
    const ruled = {
      listId: LIST_ID,
      listName: "More than 2 PS",
      listIntent: "trade",
      listKind: "copy",
      entryCount: 0,
      sharedAt: null,
      defaultPricePref: null,
      defaultPriceAbsoluteCents: null,
      defaultTradeType: null,
      currency: null,
      hasRule: true,
    };
    const manual = {
      ...ruled,
      listId: "00000000-0000-4000-a000-000000000011",
      listName: "Fixed picks",
      entryCount: 4,
      hasRule: false,
    };
    const expandedCounts = vi.fn(() => Promise.resolve(new Map([[LIST_ID, 2]])));
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        listShareableForUserInGroup: vi.fn(() => Promise.resolve([ruled, manual])),
      },
      lists: { expandedCounts },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/shareable-lists");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as { items: { listId: string; entryCount: number }[] };
    const byId = new Map(body.items.map((i) => [i.listId, i.entryCount]));
    expect(byId.get(LIST_ID)).toBe(2);
    expect(byId.get(manual.listId)).toBe(4);
    expect(expandedCounts).toHaveBeenCalledTimes(1);
    expect(expandedCounts).toHaveBeenCalledWith([LIST_ID]);
  });

  it("PATCH /{slug} rejects plain members with 403", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Renamed" }),
    });
    expect(res.status).toBe(403);
  });

  it("DELETE /{slug} rejects admins (owner only)", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve({ ...ownerMembership, role: "admin" })),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup", { method: "DELETE" });
    expect(res.status).toBe(403);
  });

  it("POST /{slug}/leave rejects the owner with 409", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/leave", { method: "POST" });
    expect(res.status).toBe(409);
  });

  it("POST /{slug}/transfer-ownership rejects self-transfer", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: USER_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("POST /{slug}/transfer-ownership answers 409 when a concurrent transfer won", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        transferOwnership: vi.fn(() => Promise.resolve(false)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: OTHER_ID }),
    });
    expect(res.status).toBe(409);
  });

  it("keeps the store's people in place in a group run by a store", async () => {
    const staff = { ...ownerMembership, role: "admin" as const, isStoreStaff: true };
    const removeMember = vi.fn();
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve({ ...group, storeId: "store-1" })),
        getMembership: vi.fn(async (_g, uid) =>
          uid === USER_ID ? { ...ownerMembership, isStoreStaff: true } : staff,
        ),
        removeMember,
      },
    });
    const base = "/api/v1/friend-groups/playgroup";
    const headers = { "content-type": "application/json" };
    const answers = await Promise.all([
      app.request(`${base}/members/${OTHER_ID}`, { method: "DELETE" }),
      app.request(`${base}/leave`, { method: "POST" }),
      app.request(`${base}/members/${OTHER_ID}/role`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ role: "member" }),
      }),
    ]);
    expect(answers.map((res) => res.status)).toEqual([409, 409, 409]);
    expect(removeMember).not.toHaveBeenCalled();
  });

  it("tells the store about an offer once, and only the group's owner makes one", async () => {
    const offer = vi.fn(() => Promise.resolve(true));
    const store = { id: GROUP_ID, slug: "hexgate", name: "Hexgate", orgId: "org-1" };
    const statusFor = async (role: "owner" | "admin", orgId: string | null) => {
      const { app } = makeApp({
        friendGroups: {
          getBySlug: vi.fn(() => Promise.resolve(group)),
          getMembership: vi.fn(() => Promise.resolve({ ...ownerMembership, role })),
        },
        storeGroups: { offer },
        storePages: { getById: vi.fn(() => Promise.resolve({ ...store, orgId })) },
      });
      const res = await app.request("/api/v1/friend-groups/playgroup/store-offer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ storeId: GROUP_ID }),
      });
      return res.status;
    };
    expect(await statusFor("admin", "org-1")).toBe(403);
    expect(await statusFor("owner", null)).toBe(404);
    expect(notifyStoreOfGroupOffer).not.toHaveBeenCalled();
    expect(await statusFor("owner", "org-1")).toBe(204);
    offer.mockResolvedValue(false);
    expect(await statusFor("owner", "org-1")).toBe(204);
    expect(notifyStoreOfGroupOffer).toHaveBeenCalledTimes(1);
  });

  it("opens only a group run by a store, and only for its owners", async () => {
    const statusFor = async (storeId: string | null, role: "owner" | "admin") => {
      const { app } = makeApp({
        friendGroups: {
          getBySlug: vi.fn(() => Promise.resolve({ ...group, storeId })),
          getMembership: vi.fn(() => Promise.resolve({ ...ownerMembership, role })),
          update: vi.fn(() => Promise.resolve({ ...group, storeId, isOpen: true })),
        },
      });
      const res = await app.request("/api/v1/friend-groups/playgroup", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isOpen: true }),
      });
      return res.status;
    };
    expect(await statusFor("store-1", "owner")).toBe(200);
    expect(await statusFor("store-1", "admin")).toBe(403);
    expect(await statusFor(null, "owner")).toBe(409);
  });

  it("POST /{slug}/transfer-ownership rejects non-member targets", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(async (_g, uid) => (uid === USER_ID ? ownerMembership : undefined)),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/transfer-ownership", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: OTHER_ID }),
    });
    expect(res.status).toBe(400);
  });

  it("PATCH /{slug}/members/{userId}/role returns 409 when demoting the owner", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/members/${OTHER_ID}/role`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "member" }),
    });
    expect(res.status).toBe(409);
  });

  it("PUT /{slug}/members/{userId}/trade-auto-accept saves the viewer's own settings", async () => {
    const setTradeAutoAccept = vi.fn();
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        listMembers: vi.fn(() =>
          Promise.resolve([{ ...enrichedOwner, isAutoAcceptingOffers: false }]),
        ),
        setTradeAutoAccept,
      },
    });
    const res = await app.request(
      `/api/v1/friend-groups/playgroup/members/${USER_ID}/trade-auto-accept`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoAcceptOffers: false, autoAcceptRequests: true }),
      },
    );
    expect(res.status).toBe(200);
    expect(setTradeAutoAccept).toHaveBeenCalledWith(group.id, USER_ID, {
      autoAcceptOffers: false,
      autoAcceptRequests: true,
    });
    expect(await res.json()).toMatchObject({ autoAcceptOffers: false, autoAcceptRequests: true });
  });

  describe("the viewer's choices about the store that runs the group", () => {
    const STORE_ID = "store-1";
    function storeApp(options: { storeId?: string | null; isStaff?: boolean; isOff?: boolean }) {
      const storeRequests = {
        setMemberChoice: vi.fn(),
        stopStockEmailsOfOtherStores: vi.fn(),
        memberChoice: vi.fn(() =>
          Promise.resolve({ isShowingOnLists: true, isGettingStockEmails: true }),
        ),
      };
      const upsert = vi.fn();
      const storeId = options.storeId === undefined ? STORE_ID : options.storeId;
      const { app } = makeApp({
        friendGroups: {
          getBySlug: vi.fn(() => Promise.resolve({ ...group, storeId })),
          getMembership: vi.fn(() =>
            Promise.resolve({ ...memberMembership, isStoreStaff: options.isStaff === true }),
          ),
        },
        storeRequests,
        userPreferences: {
          getByUserId: vi.fn(() =>
            Promise.resolve(
              options.isOff ? { data: { emailNotifications: { storeStock: false } } } : undefined,
            ),
          ),
          upsert,
        },
      });
      const put = (userId: string, setting: string, body: object) =>
        app.request(`/api/v1/friend-groups/playgroup/members/${userId}/${setting}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      return { app, put, storeRequests, upsert };
    }

    it("saves the viewer's own choices for the store", async () => {
      const { put, storeRequests, upsert } = storeApp({});

      const hidden = await put(USER_ID, "store-on-lists", { show: false });
      expect(hidden.status).toBe(204);
      expect(storeRequests.setMemberChoice).toHaveBeenLastCalledWith(USER_ID, STORE_ID, {
        isShowingOnLists: false,
      });
      const asked = await put(USER_ID, "store-stock-emails", { enabled: true });
      expect(asked.status).toBe(204);
      expect(storeRequests.setMemberChoice).toHaveBeenLastCalledWith(USER_ID, STORE_ID, {
        isGettingStockEmails: true,
      });
      expect(upsert).not.toHaveBeenCalled();
      expect(storeRequests.stopStockEmailsOfOtherStores).not.toHaveBeenCalled();
    });

    it("refuses another member, the store's own people and a group without a store", async () => {
      const cases = [
        { app: storeApp({}), userId: "someone-else", status: 403 },
        { app: storeApp({ isStaff: true }), userId: USER_ID, status: 404 },
        { app: storeApp({ storeId: null }), userId: USER_ID, status: 404 },
      ];
      for (const { app, userId, status } of cases) {
        const answers = await Promise.all([
          app.put(userId, "store-on-lists", { show: false }),
          app.put(userId, "store-stock-emails", { enabled: true }),
        ]);
        expect(answers.map((res) => res.status)).toEqual([status, status]);
        expect(app.storeRequests.setMemberChoice).not.toHaveBeenCalled();
      }
    });

    it("starts only the store asked for after the member unsubscribed from all of them", async () => {
      const { put, storeRequests, upsert } = storeApp({ isOff: true });

      await put(USER_ID, "store-stock-emails", { enabled: false });
      expect(upsert).not.toHaveBeenCalled();

      await put(USER_ID, "store-stock-emails", { enabled: true });
      expect(storeRequests.stopStockEmailsOfOtherStores).toHaveBeenCalledWith(USER_ID, STORE_ID);
      expect(upsert).toHaveBeenCalledWith(USER_ID, { emailNotifications: { storeStock: true } });
    });

    it("reports the email choice as off once the member unsubscribed", async () => {
      const detail = async (options: Parameters<typeof storeApp>[0]) => {
        const res = await storeApp(options).app.request("/api/v1/friend-groups/playgroup");
        const body = (await res.json()) as Record<string, unknown>;
        return [body.viewerShowsStoreOnLists, body.viewerGetsStoreStockEmails];
      };
      expect(await detail({})).toEqual([true, true]);
      expect(await detail({ isOff: true })).toEqual([true, false]);
      expect(await detail({ isStaff: true })).toEqual([null, false]);
      expect(await detail({ storeId: null })).toEqual([null, false]);
    });
  });

  it("PUT /{slug}/members/{userId}/trade-auto-accept refuses another member's settings", async () => {
    const setTradeAutoAccept = vi.fn();
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        setTradeAutoAccept,
      },
    });
    const res = await app.request(
      `/api/v1/friend-groups/playgroup/members/${OTHER_ID}/trade-auto-accept`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoAcceptOffers: false, autoAcceptRequests: false }),
      },
    );
    expect(res.status).toBe(403);
    expect(setTradeAutoAccept).not.toHaveBeenCalled();
  });

  it("DELETE /{slug}/members/{userId} returns 409 when kicking the owner", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/members/${OTHER_ID}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(409);
  });

  it("POST /{slug}/invites/{userId}/accept adds the member and consumes the request (204)", async () => {
    const addMember = vi.fn();
    const deleteInvite = vi.fn();
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(ownerMembership)),
        getInvite: vi.fn(() =>
          Promise.resolve({
            id: "req",
            groupId: GROUP_ID,
            userId: OTHER_ID,
            direction: "request",
            createdAt: now,
          }),
        ),
        addMember,
        deleteInvite,
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/invites/${OTHER_ID}/accept`, {
      method: "POST",
    });
    expect(res.status).toBe(204);
    expect(addMember).toHaveBeenCalledWith(group.id, OTHER_ID, "member");
    expect(deleteInvite).toHaveBeenCalledWith(group.id, OTHER_ID);
  });

  it("POST /{slug}/invites/{userId}/accept answers a non-member approving their own request with 404", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getInvite: vi.fn(() =>
          Promise.resolve({
            id: "req",
            groupId: GROUP_ID,
            userId: USER_ID,
            direction: "request",
            createdAt: now,
          }),
        ),
        getMembership: vi.fn(() => Promise.resolve(undefined)),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/invites/${USER_ID}/accept`, {
      method: "POST",
    });
    expect(res.status).toBe(404);
  });

  it("POST /{slug}/lists shares a list owned by the viewer", async () => {
    const share = vi.fn(() => Promise.resolve());
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        share,
      },
      lists: { getByIdForUser: vi.fn(() => Promise.resolve({ id: LIST_ID })) },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/lists", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listId: LIST_ID }),
    });
    expect(res.status).toBe(204);
    expect(share).toHaveBeenCalledWith(GROUP_ID, LIST_ID, USER_ID);
  });

  it("POST /{slug}/lists rejects sharing someone else's list with 404", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
      lists: { getByIdForUser: vi.fn(() => Promise.resolve(undefined)) },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/lists", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ listId: LIST_ID }),
    });
    expect(res.status).toBe(404);
  });

  describe("DELETE /{slug}/lists/{listId} on a trade list", () => {
    const TRADE_ID = "e0000000-0001-4000-a000-000000000001";

    function unshareApp() {
      const unshare = vi.fn(() => Promise.resolve());
      const markAutoCancelled = vi.fn(() => Promise.resolve(1));
      const { app } = makeApp({
        friendGroups: {
          getBySlug: vi.fn(() => Promise.resolve(group)),
          getMembership: vi.fn(() => Promise.resolve(memberMembership)),
          unshare,
        },
        lists: {
          getByIdForUser: vi.fn(() => Promise.resolve({ id: LIST_ID, intent: "trade" })),
        },
        friendGroupMatches: {
          giverPrintingSupply: vi.fn(() =>
            Promise.resolve({ unreservedCopyIds: [], hasAny: false }),
          ),
        },
        cardTrades: {
          listPendingPrintingIdsForGiverInGroup: vi.fn(() => Promise.resolve(["printing-1"])),
          listPendingForGiverPrinting: vi.fn(() =>
            Promise.resolve([
              { id: TRADE_ID, groupId: GROUP_ID, quantity: 1, initiator: "receiver" },
            ]),
          ),
          listCancelSummaries: vi.fn(() =>
            Promise.resolve([
              {
                id: TRADE_ID,
                cardId: "card-1",
                printingId: "printing-1",
                quantity: 1,
                counterpartyName: "Mara",
              },
            ]),
          ),
          markAutoCancelled,
        },
      });
      return { app, unshare, markAutoCancelled };
    }

    it("refuses with the trades it would cancel when unconfirmed", async () => {
      const { app, markAutoCancelled } = unshareApp();

      const res = await app.request(`/api/v1/friend-groups/playgroup/lists/${LIST_ID}`, {
        method: "DELETE",
      });

      expect(res.status).toBe(409);
      expect(await readJson(res)).toMatchObject({
        code: "CONFLICT",
        data: { trades: [{ id: TRADE_ID, counterpartyName: "Mara" }] },
      });
      expect(markAutoCancelled).not.toHaveBeenCalled();
    });

    it("unshares and cancels the trades the request confirms", async () => {
      const { app, unshare, markAutoCancelled } = unshareApp();

      const res = await app.request(`/api/v1/friend-groups/playgroup/lists/${LIST_ID}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cancelTradeIds: [TRADE_ID] }),
      });

      expect(res.status).toBe(204);
      expect(unshare).toHaveBeenCalledWith(GROUP_ID, LIST_ID);
      expect(markAutoCancelled).toHaveBeenCalledWith(TRADE_ID);
    });
  });

  it("POST /{slug}/collections shares a personal collection the viewer owns", async () => {
    const shareCollection = vi.fn(() => Promise.resolve());
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        shareCollection,
      },
      collections: {
        getAccessForUser: vi.fn(() =>
          Promise.resolve({
            collection: { id: COLLECTION_ID, userId: USER_ID },
            viewerCanAdmin: true,
          }),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/collections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ collectionId: COLLECTION_ID }),
    });
    expect(res.status).toBe(204);
    expect(shareCollection).toHaveBeenCalledWith(GROUP_ID, COLLECTION_ID, USER_ID);
  });

  it("POST /{slug}/collections rejects sharing a pooled (group-owned) collection with 404", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
      collections: {
        getAccessForUser: vi.fn(() =>
          Promise.resolve({
            collection: { id: COLLECTION_ID, userId: null },
            viewerCanAdmin: true,
          }),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/collections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ collectionId: COLLECTION_ID }),
    });
    expect(res.status).toBe(404);
  });

  it("POST /{slug}/collections rejects sharing someone else's collection with 404", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
      collections: {
        getAccessForUser: vi.fn(() =>
          Promise.resolve({
            collection: { id: COLLECTION_ID, userId: OTHER_ID },
            viewerCanAdmin: false,
          }),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/collections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ collectionId: COLLECTION_ID }),
    });
    expect(res.status).toBe(404);
  });

  it("DELETE /{slug}/collections/{id} unshares a collection the viewer owns", async () => {
    const unshareCollection = vi.fn(() => Promise.resolve());
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        unshareCollection,
      },
      collections: {
        getAccessForUser: vi.fn(() =>
          Promise.resolve({
            collection: { id: COLLECTION_ID, userId: USER_ID },
            viewerCanAdmin: true,
          }),
        ),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/collections/${COLLECTION_ID}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(204);
    expect(unshareCollection).toHaveBeenCalledWith(GROUP_ID, COLLECTION_ID);
  });

  it("GET /{slug}/collections/{id} returns the shared collection when viewer is a member", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getSharedCollection: vi.fn(() =>
          Promise.resolve({
            collection: {
              id: COLLECTION_ID,
              userId: OTHER_ID,
              name: "Friend's Binder",
              description: null,
              sortOrder: 0,
            },
            ownerName: "Friend",
            viewerRole: "member",
          }),
        ),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/collections/${COLLECTION_ID}`);
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as { collection: { name: string }; viewerRole: string };
    expect(body.collection.name).toBe("Friend's Binder");
    expect(body.viewerRole).toBe("member");
  });

  // The route nulls notesPrivate for every viewer but the owner.
  describe("GET /{slug}/collections/{id} private notes", () => {
    const sharedCopyRow = {
      id: "a0000000-0001-4000-a000-000000000020",
      printingId: "a0000000-0001-4000-a000-000000000030",
      collectionId: COLLECTION_ID,
      groupId: null,
      onLoan: false,
      reserved: false,
      createdAt: now,
      condition: "near-mint",
      grader: null,
      grade: null,
      notesPublic: "Pack fresh",
      notesPrivate: "paid too much",
      isAltered: false,
      isProxy: false,
      links: [],
    };

    const sharedBy = (ownerUserId: string) => ({
      getBySlug: vi.fn(() => Promise.resolve(group)),
      getSharedCollection: vi.fn(() =>
        Promise.resolve({
          collection: {
            id: COLLECTION_ID,
            userId: ownerUserId,
            name: "Friend's Binder",
            description: null,
            sortOrder: 0,
          },
          ownerName: "Friend",
          viewerRole: "member" as const,
        }),
      ),
    });

    it("nulls notesPrivate for a non-owner member, keeping public metadata", async () => {
      const { app } = makeApp({
        friendGroups: sharedBy(OTHER_ID),
        copies: { listForCollection: vi.fn(() => Promise.resolve([sharedCopyRow])) },
      });
      const res = await app.request(`/api/v1/friend-groups/playgroup/collections/${COLLECTION_ID}`);
      expect(res.status).toBe(200);
      const body = (await readJson(res)) as {
        copies: {
          condition: string | null;
          notesPublic: string | null;
          notesPrivate: string | null;
        }[];
      };
      expect(body.copies[0]!.condition).toBe("near-mint");
      expect(body.copies[0]!.notesPublic).toBe("Pack fresh");
      expect(body.copies[0]!.notesPrivate).toBeNull();
    });

    it("keeps notesPrivate when the viewer is the collection owner", async () => {
      const { app } = makeApp({
        friendGroups: sharedBy(USER_ID),
        copies: { listForCollection: vi.fn(() => Promise.resolve([sharedCopyRow])) },
      });
      const res = await app.request(`/api/v1/friend-groups/playgroup/collections/${COLLECTION_ID}`);
      expect(res.status).toBe(200);
      const body = (await readJson(res)) as { copies: { notesPrivate: string | null }[] };
      expect(body.copies[0]!.notesPrivate).toBe("paid too much");
    });
  });

  it("GET /{slug}/collections/{id} returns 404 when viewer is not a group member", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getSharedCollection: vi.fn(() => Promise.resolve(undefined)),
      },
    });
    const res = await app.request(`/api/v1/friend-groups/playgroup/collections/${COLLECTION_ID}`);
    expect(res.status).toBe(404);
  });

  it("GET /{slug}/shareable-collections returns the viewer's collections", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
        collectionShareableForUserInGroup: vi.fn(() =>
          Promise.resolve([
            {
              collectionId: COLLECTION_ID,
              collectionName: "Binder A",
              copyCount: 12,
              sharedAt: now,
            },
            { collectionId: "other-col", collectionName: "Binder B", copyCount: 0, sharedAt: null },
          ]),
        ),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/shareable-collections");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      items: { copyCount: number; sharedAt: string | null }[];
    };
    expect(body.items).toHaveLength(2);
    expect(body.items.map((item) => item.copyCount)).toEqual([12, 0]);
    expect(body.items[0]?.sharedAt).toBe(now.toISOString());
    expect(body.items[1]?.sharedAt).toBeNull();
  });

  it("GET /{slug}/matches returns both panels", async () => {
    const { app } = makeApp({
      friendGroups: {
        getBySlug: vi.fn(() => Promise.resolve(group)),
        getMembership: vi.fn(() => Promise.resolve(memberMembership)),
      },
      friendGroupMatches: {
        othersHaveYourWants: vi.fn(() => Promise.resolve([])),
        othersWantYourHaves: vi.fn(() => Promise.resolve([])),
      },
    });
    const res = await app.request("/api/v1/friend-groups/playgroup/matches");
    expect(res.status).toBe(200);
    const body = (await readJson(res)) as {
      othersHaveYourWants: unknown[];
      othersWantYourHaves: unknown[];
    };
    expect(body.othersHaveYourWants).toEqual([]);
    expect(body.othersWantYourHaves).toEqual([]);
  });
});

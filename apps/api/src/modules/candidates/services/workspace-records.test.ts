import type { WorkspaceQueueItem } from "@openrift/shared/contracts/admin/catalog-workspace";
import { describe, expect, it, vi } from "vitest";

import type { AdminAccess } from "../../../middleware/require-admin.js";
import { faceWorkCounts, printingWorkCounts } from "../lib/record-work.js";
import type { WorkspaceRepos } from "./workspace-queue.js";
import { listWorkspaceRecords, offsetCursor } from "./workspace-records.js";

const ADMIN: AdminAccess = { isAdmin: true, sections: [] };
const DESK: AdminAccess = { isAdmin: false, sections: ["printing-desk"] };
const T1 = new Date("2026-10-21T09:00:00.000Z");

function printing(id: string) {
  return {
    id,
    cardSlug: "jinx-loose-cannon",
    cardName: "Jinx, Loose Cannon",
    cardType: "unit",
    setName: "Origins",
    shortCode: "OGN-030",
    publicCode: "OGN-030/298",
    language: "EN",
    rarity: "rare",
    finish: "normal",
    imageUrl: null,
    faceCount: 1,
    isDoubleSided: false,
    imageCount: 0,
    markers: [],
    channelLabel: null,
    status: null,
    updatedAt: T1,
  };
}

function makeRepos() {
  return {
    workspaceRecords: {
      listPrintingRecords: vi.fn().mockResolvedValue({
        rows: [printing("p-1"), printing("p-2"), printing("p-3")],
        total: 7,
      }),
      listFaceRecords: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
      deskScope: vi.fn().mockResolvedValue({ promoIds: ["promo"], createdIds: ["own"] }),
    },
    adminEvents: { printingIdsCreatedBy: vi.fn().mockResolvedValue(["own"]) },
  };
}

function list(
  repos: ReturnType<typeof makeRepos>,
  access: AdminAccess,
  input: Parameters<typeof listWorkspaceRecords>[1]["input"],
) {
  return listWorkspaceRecords(repos as unknown as WorkspaceRepos, {
    access,
    userId: "user-1",
    input,
  });
}

describe("listWorkspaceRecords", () => {
  it("returns a page, the next cursor and the total", async () => {
    const response = await list(makeRepos(), ADMIN, { kind: "printing", limit: 2 });
    expect(response.rows.map((row) => row.id)).toEqual(["p-1", "p-2"]);
    expect(response.nextCursor).not.toBeNull();
    expect(response.total).toBe(7);
  });

  it("passes the cursor down as a row offset and the next cursor past this page", async () => {
    const repos = makeRepos();
    const response = await list(repos, ADMIN, { kind: "printing", limit: 2, cursor: "4" });
    expect(repos.workspaceRecords.listPrintingRecords).toHaveBeenCalledWith(
      expect.objectContaining({ offset: 4, limit: 2 }),
    );
    expect(response.nextCursor).toBe("6");
  });

  it("passes the filter and the caller's created printings for mine", async () => {
    const repos = makeRepos();
    await list(repos, ADMIN, { kind: "printing", filter: "mine" });
    expect(repos.adminEvents.printingIdsCreatedBy).toHaveBeenCalledWith("user-1");
    expect(repos.workspaceRecords.listPrintingRecords).toHaveBeenCalledWith(
      expect.objectContaining({ filter: "mine", mineIds: ["own"], printingIds: undefined }),
    );
  });

  it("scopes a desk holder to promo and own printings", async () => {
    const repos = makeRepos();
    await list(repos, DESK, { kind: "printing", filter: "mine" });
    expect(repos.workspaceRecords.listPrintingRecords).toHaveBeenCalledWith(
      expect.objectContaining({ mineIds: ["own"], printingIds: ["promo", "own"] }),
    );
    expect(repos.adminEvents.printingIdsCreatedBy).not.toHaveBeenCalled();
  });

  it("reads a desk holder's scope once and hands it to the face work", async () => {
    const repos = makeRepos();
    const loadRecordItems = vi.fn().mockResolvedValue([]);
    await listWorkspaceRecords(repos as unknown as WorkspaceRepos, {
      access: DESK,
      userId: "user-1",
      input: { kind: "face" },
      loadRecordItems,
    });
    expect(repos.workspaceRecords.deskScope).toHaveBeenCalledTimes(1);
    expect(loadRecordItems).toHaveBeenCalledWith({
      promoIds: new Set(["promo"]),
      createdIds: new Set(["own"]),
    });
  });

  it("passes a face filter and drops one that belongs to printings", async () => {
    const repos = makeRepos();
    await list(repos, ADMIN, { kind: "face", filter: "substitute" });
    expect(repos.workspaceRecords.listFaceRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: "substitute" }),
    );
    await list(repos, ADMIN, { kind: "face", filter: "promo" });
    expect(repos.workspaceRecords.listFaceRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: undefined }),
    );
  });
});

function item(overrides: Partial<WorkspaceQueueItem>): WorkspaceQueueItem {
  return {
    id: "face:f-1",
    owner: "face",
    segment: "open",
    ownerId: "f-1",
    cardSlug: "jinx-loose-cannon",
    cardName: "Jinx, Loose Cannon",
    label: "OGN-030",
    reason: "source-difference",
    provider: "provider-a",
    isContributor: false,
    decisions: 1,
    fields: ["artist"],
    createdAt: "2026-10-21T09:00:00.000Z",
    ...overrides,
  };
}

describe("offsetCursor", () => {
  it("reads a missing cursor as the first row", () => {
    expect(offsetCursor(undefined)).toBe(0);
    expect(offsetCursor("200")).toBe(200);
  });
});

describe("faceWorkCounts", () => {
  it("adds up images and field differences per face and skips other owners", () => {
    const work = faceWorkCounts([
      item({ fields: ["artist", "rarity"] }),
      item({ reason: "contributor-proposal", fields: ["flavorText"] }),
      item({ reason: "new-image", decisions: 2, fields: [] }),
      item({ ownerId: "f-2", reason: "image-rehost-failed", fields: [] }),
      item({ owner: "printing", ownerId: "p-1" }),
    ]);
    expect(Object.fromEntries(work)).toEqual({
      "f-1": { pendingImages: 2, pendingFields: 3 },
      "f-2": { pendingImages: 1, pendingFields: 0 },
    });
  });
});

describe("listWorkspaceRecords face work", () => {
  const face = { ...printing("f-1"), printingCount: 1, artist: null, artVariant: "normal" };

  function faceRepos() {
    const repos = makeRepos();
    repos.workspaceRecords.listFaceRecords.mockResolvedValue({ rows: [face], total: 1 });
    return repos;
  }

  function listFaces(
    repos: ReturnType<typeof makeRepos>,
    filter?: "needs-review" | "shared",
  ): ReturnType<typeof listWorkspaceRecords> {
    return listWorkspaceRecords(repos as unknown as WorkspaceRepos, {
      access: ADMIN,
      userId: "user-1",
      input: { kind: "face", filter },
      loadRecordItems: () => Promise.resolve([item({ reason: "new-image", fields: [] })]),
    });
  }

  it("puts the open work on the face's row", async () => {
    const response = await listFaces(faceRepos());
    expect(response.rows[0]).toMatchObject({ id: "f-1", pendingImages: 1, pendingFields: 0 });
  });

  it("limits the needs-review filter to faces with open work", async () => {
    const repos = faceRepos();
    await listFaces(repos, "needs-review");
    expect(repos.workspaceRecords.listFaceRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: undefined, faceIds: ["f-1"] }),
    );
    await listFaces(repos, "shared");
    expect(repos.workspaceRecords.listFaceRecords).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: "shared", faceIds: undefined }),
    );
  });
});

describe("printingWorkCounts", () => {
  it("counts open field differences per printing and skips new printings and listings", () => {
    const work = printingWorkCounts([
      item({ owner: "printing", ownerId: "p-1", fields: ["finish", "language"] }),
      item({ owner: "printing", ownerId: "p-1", reason: "contributor-proposal", fields: [] }),
      item({ owner: "printing", ownerId: "p-2", segment: "new", reason: "new-printing" }),
      item({ owner: "printing", ownerId: "p-3", reason: "listing", fields: ["listing"] }),
      item({}),
    ]);
    expect(Object.fromEntries(work)).toEqual({ "p-1": { pendingFields: 3 } });
  });
});

describe("listWorkspaceRecords review filters", () => {
  const work = [
    item({ owner: "printing", ownerId: "p-1" }),
    item({ owner: "printing", ownerId: "promo" }),
    item({ ownerId: "f-1", reason: "new-image", fields: [] }),
    item({ ownerId: "f-2" }),
  ];

  function listWithWork(
    repos: ReturnType<typeof makeRepos>,
    access: AdminAccess,
    input: Parameters<typeof listWorkspaceRecords>[1]["input"],
  ) {
    return listWorkspaceRecords(repos as unknown as WorkspaceRepos, {
      access,
      userId: "user-1",
      input,
      loadRecordItems: () => Promise.resolve(work),
    });
  }

  it("limits printings to those with open differences and puts the count on the row", async () => {
    const repos = makeRepos();
    const response = await listWithWork(repos, ADMIN, { kind: "printing", filter: "needs-review" });
    expect(repos.workspaceRecords.listPrintingRecords).toHaveBeenCalledWith(
      expect.objectContaining({ filter: undefined, printingIds: ["p-1", "promo"] }),
    );
    expect(response.rows[0]).toMatchObject({ id: "p-1", pendingFields: 1 });
  });

  it("keeps a desk holder's scope under the needs-review filter", async () => {
    const repos = makeRepos();
    await listWithWork(repos, DESK, { kind: "printing", filter: "needs-review" });
    expect(repos.workspaceRecords.listPrintingRecords).toHaveBeenCalledWith(
      expect.objectContaining({ printingIds: ["promo"] }),
    );
  });

  it("reads the open work for printings only under the needs-review filter", async () => {
    const loadRecordItems = vi.fn().mockResolvedValue(work);
    await listWorkspaceRecords(makeRepos() as unknown as WorkspaceRepos, {
      access: ADMIN,
      userId: "user-1",
      input: { kind: "printing", filter: "promo" },
      loadRecordItems,
    });
    expect(loadRecordItems).not.toHaveBeenCalled();
  });

  it("limits faces to those with a new image", async () => {
    const repos = makeRepos();
    await listWithWork(repos, ADMIN, { kind: "face", filter: "new-images" });
    expect(repos.workspaceRecords.listFaceRecords).toHaveBeenCalledWith(
      expect.objectContaining({ filter: undefined, faceIds: ["f-1"] }),
    );
  });
});

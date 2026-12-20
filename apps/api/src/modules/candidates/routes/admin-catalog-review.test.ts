import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import { readJson } from "../../../test/read-json.js";
import type { Variables } from "../../../types.js";
import { adminCatalogReviewRouter } from "./admin-catalog-review.js";

const USER_ID = "a0000000-0001-4000-a000-000000000001";
const BASE = "/api/admin/v1/catalog";

const pendingSubmission = {
  id: "sub-1",
  status: "pending",
  kind: "correction",
  candidateCardId: "a0000000-0001-4000-a000-0000000000c1",
};

const candidate = {
  id: "a0000000-0001-4000-a000-0000000000c1",
  provider: "usersubmission",
  externalId: "jinx--20260901--u1",
  name: "Jinx",
  normName: "jinx",
};

const repos = {
  providerSettings: { helperReviewableProviders: vi.fn() },
  cardSubmissions: {
    pendingReviewQueueRows: vi.fn(),
    getByCandidateCardId: vi.fn(),
    lockByCandidateCardId: vi.fn(),
    liveCardByNormName: vi.fn(),
    getByExternalId: vi.fn(),
    resolve: vi.fn(),
    setResolutionMessage: vi.fn(),
    setCard: vi.fn(),
    candidatePrintingImageUrls: vi.fn(),
  },
  candidateCards: {
    listCatalogSourceRows: vi.fn(),
    listSourceReviewGroups: vi.fn(),
    cardSlugsByNormNames: vi.fn(),
    candidateCardById: vi.fn(),
    checkCandidateCard: vi.fn(),
    checkCandidatePrintingsForCard: vi.fn(),
    moveCandidateCardToCard: vi.fn(),
    removePrintingLinkOverridesForCandidateCard: vi.fn(),
  },
  catalogMutations: {
    getFullCardById: vi.fn(),
    getCardBySlug: vi.fn(),
    updateCardById: vi.fn(),
    acceptNewCardFromSources: vi.fn(),
  },
  catalog: { refreshCatalogViews: vi.fn() },
  ignoredCandidates: { ignoreCards: vi.fn() },
  printingImages: { originalUrlsInUse: vi.fn() },
  ingest: {
    allUnlinkedCandidatePrintings: vi.fn(),
    allCardNorms: vi.fn(),
    allCardNameAliases: vi.fn(),
    allPrintingKeys: vi.fn(),
    allPrintingLinkOverrides: vi.fn(),
    pairedCards: vi.fn(),
  },
  adminEvents: { insert: vi.fn() },
};

const services = {
  notifySubmitterOfCardAcceptance: vi.fn(),
  notifySubmitterOfCardRejection: vi.fn(),
};

let adminAccess: { isAdmin: boolean; sections: string[] } = { isAdmin: true, sections: [] };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER_ID } as never);
  c.set("adminAccess", adminAccess as never);
  c.set("repos", repos as never);
  c.set("services", services as never);
  c.set("io", {} as never);
  c.set("transact", ((fn: (r: unknown) => unknown) => fn(repos)) as never);
  await next();
});
registerRouterForTest(app, adminCatalogReviewRouter);

async function post(path: string, body: unknown): Promise<Response> {
  return await app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function resetDefaults(): void {
  vi.resetAllMocks();
  adminAccess = { isAdmin: true, sections: [] };
  repos.providerSettings.helperReviewableProviders.mockResolvedValue(new Set(["usersubmission"]));
  repos.cardSubmissions.pendingReviewQueueRows.mockResolvedValue([]);
  repos.cardSubmissions.getByCandidateCardId.mockResolvedValue(pendingSubmission);
  repos.cardSubmissions.lockByCandidateCardId.mockResolvedValue(pendingSubmission);
  services.notifySubmitterOfCardAcceptance.mockResolvedValue(undefined);
  services.notifySubmitterOfCardRejection.mockResolvedValue(undefined);
  repos.cardSubmissions.liveCardByNormName.mockResolvedValue({ id: "card-1", slug: "jinx" });
  repos.cardSubmissions.getByExternalId.mockResolvedValue(pendingSubmission);
  repos.cardSubmissions.candidatePrintingImageUrls.mockResolvedValue([]);
  repos.candidateCards.listCatalogSourceRows.mockResolvedValue([]);
  repos.candidateCards.listSourceReviewGroups.mockResolvedValue([]);
  repos.candidateCards.cardSlugsByNormNames.mockResolvedValue([]);
  repos.candidateCards.candidateCardById.mockResolvedValue(candidate);
  repos.catalogMutations.getFullCardById.mockResolvedValue({ id: "card-1", name: "Jinx" });
  repos.catalogMutations.getCardBySlug.mockResolvedValue({
    id: "a0000000-0001-4000-a000-000000000009",
    name: "Ekko",
  });
  repos.printingImages.originalUrlsInUse.mockResolvedValue(new Set());
  repos.ingest.allUnlinkedCandidatePrintings.mockResolvedValue([]);
  repos.ingest.allCardNorms.mockResolvedValue([]);
  repos.ingest.allCardNameAliases.mockResolvedValue([]);
  repos.ingest.allPrintingKeys.mockResolvedValue([]);
  repos.ingest.allPrintingLinkOverrides.mockResolvedValue([]);
  repos.ingest.pairedCards.mockResolvedValue([]);
}

describe(`GET ${BASE}/review`, () => {
  beforeEach(resetDefaults);

  it("returns the queue with counts", async () => {
    repos.cardSubmissions.pendingReviewQueueRows.mockResolvedValue([
      {
        id: "sub-1",
        kind: "image",
        provider: "usersubmission",
        cardName: "Jinx",
        normName: "jinx",
        candidateCardId: "a0000000-0001-4000-a000-0000000000c1",
        submitterName: "Ekko Fan",
        note: null,
        proposedDiff: ["printing.OGN-002|foil||EN.image"],
        uncheckedPrintings: 1,
        newPrintings: 0,
        createdAt: new Date("2026-09-01T10:00:00Z"),
      },
    ]);
    repos.candidateCards.cardSlugsByNormNames.mockResolvedValue([
      { normName: "jinx", slug: "jinx" },
    ]);

    const res = await app.request(`${BASE}/review`);

    expect(res.status).toBe(200);
    const json = await readJson(res);
    expect(json.counts).toEqual({ open: 1, contributors: 1, sources: 0 });
    expect(json.items[0]).toMatchObject({ id: "sub-1", kind: "image", cardSlug: "jinx" });
  });
});

describe(`GET ${BASE}/sources`, () => {
  beforeEach(resetDefaults);

  const sourceRow = {
    provider: "playloltcg",
    rows: 4,
    printingRows: 9,
    isHidden: false,
    isFavorite: true,
    helperReviewable: false,
    sortOrder: 1,
    lastUploadedAt: new Date("2026-09-01T10:00:00Z"),
    ignoredCount: 2,
    uncheckedRows: 3,
  };

  it("returns the contributors row first with the queue counts", async () => {
    repos.candidateCards.listCatalogSourceRows.mockResolvedValue([sourceRow]);
    repos.candidateCards.listSourceReviewGroups.mockResolvedValue([{ provider: "playloltcg" }]);

    const res = await app.request(`${BASE}/sources`);

    expect(res.status).toBe(200);
    const json = await readJson(res);
    expect(json.sources.map((source: { provider: string }) => source.provider)).toEqual([
      "usersubmission",
      "playloltcg",
    ]);
    expect(json.sources[1]).toMatchObject({
      kind: "upload",
      inReview: 1,
      lastUploadedAt: "2026-09-01T10:00:00.000Z",
    });
  });

  it("hides providers outside a grant holder's scope and zeroes the contributors counters", async () => {
    adminAccess = { isAdmin: false, sections: ["card-review"] };
    repos.providerSettings.helperReviewableProviders.mockResolvedValue(new Set(["gallery"]));
    repos.candidateCards.listCatalogSourceRows.mockResolvedValue([
      sourceRow,
      { ...sourceRow, provider: "usersubmission", rows: 6, ignoredCount: 3 },
    ]);
    repos.cardSubmissions.pendingReviewQueueRows.mockResolvedValue([
      { provider: "usersubmission" },
    ]);

    const res = await app.request(`${BASE}/sources`);

    expect(res.status).toBe(200);
    const json = await readJson(res);
    expect(json.sources.map((source: { provider: string }) => source.provider)).toEqual([
      "usersubmission",
    ]);
    expect(json.sources[0]).toMatchObject({ rows: 0, inReview: 0, ignoredCount: 0 });
  });
});

describe(`POST ${BASE}/submissions/{id}/accept`, () => {
  beforeEach(resetDefaults);

  it("applies the ticked card field and reports the outcome", async () => {
    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({
      status: "accepted",
      applied: 1,
      createdPrintingIds: [],
      skipped: [],
    });
  });

  it("thanks the submitter once the submission is accepted", async () => {
    repos.cardSubmissions.getByCandidateCardId
      .mockResolvedValueOnce(pendingSubmission)
      .mockResolvedValueOnce({ ...pendingSubmission, status: "accepted" });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(res.status).toBe(200);
    expect(services.notifySubmitterOfCardAcceptance).toHaveBeenCalledExactlyOnceWith(
      repos,
      "sub-1",
    );
  });

  it("answers the accept without waiting for the thank-you email to go out", async () => {
    repos.cardSubmissions.getByCandidateCardId
      .mockResolvedValueOnce(pendingSubmission)
      .mockResolvedValueOnce({ ...pendingSubmission, status: "accepted" });
    services.notifySubmitterOfCardAcceptance.mockReturnValue(Promise.withResolvers<void>().promise);

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(res.status).toBe(200);
    expect(services.notifySubmitterOfCardAcceptance).toHaveBeenCalledTimes(1);
  });

  it("sends no thank-you when the submission did not end up accepted", async () => {
    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(res.status).toBe(200);
    expect(services.notifySubmitterOfCardAcceptance).not.toHaveBeenCalled();
  });

  it("returns 409 when the submission is already settled", async () => {
    repos.cardSubmissions.getByCandidateCardId.mockResolvedValue({
      ...pendingSubmission,
      status: "rejected",
    });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {});
    expect(res.status).toBe(409);
    expect(services.notifySubmitterOfCardAcceptance).not.toHaveBeenCalled();
  });

  it("returns 404 when no submission points at the candidate", async () => {
    repos.cardSubmissions.getByCandidateCardId.mockResolvedValue(null);

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {});
    expect(res.status).toBe(404);
  });

  it("lets a grant holder accept a candidate from a helper-reviewable provider", async () => {
    adminAccess = { isAdmin: false, sections: ["card-review"] };

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {
      cardFields: [{ field: "energy", value: 3 }],
    });

    expect(res.status).toBe(200);
    expect(repos.providerSettings.helperReviewableProviders).toHaveBeenCalled();
  });

  it("returns 403 for a grant holder whose providers exclude the candidate", async () => {
    adminAccess = { isAdmin: false, sections: ["card-review"] };
    repos.providerSettings.helperReviewableProviders.mockResolvedValue(new Set(["gallery"]));

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/accept`, {});

    expect(res.status).toBe(403);
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
  });
});

describe(`POST ${BASE}/submissions/{id}/reject`, () => {
  beforeEach(resetDefaults);

  it("returns 204, records the reason and ignores the candidate", async () => {
    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/reject`, {
      reason: "duplicate",
      note: null,
    });

    expect(res.status).toBe(204);
    expect(repos.cardSubmissions.setResolutionMessage).toHaveBeenCalledWith("sub-1", {
      reason: "duplicate",
      note: null,
      resolvedByUserId: USER_ID,
    });
    expect(repos.ignoredCandidates.ignoreCards).toHaveBeenCalledWith([
      { provider: "usersubmission", externalId: "jinx--20260901--u1" },
    ]);
  });

  it("tells the submitter once the submission is rejected", async () => {
    repos.cardSubmissions.getByCandidateCardId
      .mockResolvedValueOnce(pendingSubmission)
      .mockResolvedValueOnce({ ...pendingSubmission, status: "rejected" });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/reject`, {
      reason: "bad_image",
      note: "Wrong card in the photo",
    });

    expect(res.status).toBe(204);
    expect(services.notifySubmitterOfCardRejection).toHaveBeenCalledExactlyOnceWith(repos, "sub-1");
  });

  it("returns 400 and changes nothing without a reason", async () => {
    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/reject`, {
      note: "Seen it before",
    });

    expect(res.status).toBe(400);
    expect(repos.ignoredCandidates.ignoreCards).not.toHaveBeenCalled();
    expect(repos.cardSubmissions.resolve).not.toHaveBeenCalled();
  });

  it("returns 409 for an already settled submission", async () => {
    repos.cardSubmissions.getByCandidateCardId.mockResolvedValue({
      ...pendingSubmission,
      status: "accepted",
    });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/reject`, {
      reason: "other",
      note: "Already handled",
    });
    expect(res.status).toBe(409);
    expect(services.notifySubmitterOfCardRejection).not.toHaveBeenCalled();
  });
});

describe(`POST ${BASE}/submissions/{id}/move`, () => {
  beforeEach(resetDefaults);

  it("moves the submission and returns the new card's slug", async () => {
    repos.catalogMutations.getFullCardById.mockResolvedValue({
      id: "a0000000-0001-4000-a000-000000000009",
      name: "Ekko",
      normName: "ekko",
      slug: "ekko",
    });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/move`, {
      cardId: "a0000000-0001-4000-a000-000000000009",
    });

    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ cardSlug: "ekko" });
    expect(repos.candidateCards.moveCandidateCardToCard).toHaveBeenCalledWith(
      "a0000000-0001-4000-a000-0000000000c1",
      {
        name: "Ekko",
        normName: "ekko",
      },
    );
  });

  it("returns 409 for an already settled submission", async () => {
    repos.cardSubmissions.getByCandidateCardId.mockResolvedValue({
      ...pendingSubmission,
      status: "rejected",
    });

    const res = await post(`${BASE}/submissions/a0000000-0001-4000-a000-0000000000c1/move`, {
      cardId: "a0000000-0001-4000-a000-000000000009",
    });
    expect(res.status).toBe(409);
  });
});

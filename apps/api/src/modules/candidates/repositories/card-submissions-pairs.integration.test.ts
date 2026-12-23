import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createDbContext,
  createTestContext,
  seedTestUser,
} from "../../../test/integration-context.js";
import { candidateCardsRepo } from "./candidate-cards.js";
import { cardSubmissionsRepo } from "./card-submissions.js";
import { ingestRepo } from "./ingest.js";

const userId = crypto.randomUUID();
const SHARED_URL = `https://example.test/pairs/${crypto.randomUUID()}.png`;
const PAIRED_URL = `https://example.test/pairs/${crypto.randomUUID()}.png`;

const ctx = createDbContext(userId);

describe.skipIf(!ctx)("paired sides of a submission (integration)", () => {
  const { db } = ctx!;
  const submissions = cardSubmissionsRepo(db);
  const ingest = ingestRepo(db);
  const candidateCardIds: string[] = [];
  const submissionIds: string[] = [];
  const pairId = crypto.randomUUID();
  let ownCardId = "";
  let otherSubmissionCardId = "";
  let pairedCardId = "";
  let ownPrintingId = "";
  let pairedPrintingId = "";

  async function card(name: string, submittedByUserId: string | null = userId): Promise<string> {
    const id = await ingest.insertCandidateCard({
      provider: USER_SUBMISSION_PROVIDER,
      externalId: `pairs-${crypto.randomUUID()}`,
      name,
      normName: name.toLowerCase(),
      domains: [],
      submittedByUserId,
    });
    candidateCardIds.push(id);
    return id;
  }

  async function printing(candidateCardId: string, imageUrl: string, pair: string | null = null) {
    return ingest.insertCandidatePrinting({
      candidateCardId,
      shortCode: "PRS-001",
      externalId: `pairs-p-${crypto.randomUUID()}`,
      imageUrl,
      pairId: pair,
    });
  }

  beforeAll(async () => {
    await seedTestUser(db, { id: userId });
    ownCardId = await card("Gold");
    ownPrintingId = await printing(ownCardId, SHARED_URL, pairId);
    pairedCardId = await card("Glory");
    pairedPrintingId = await printing(pairedCardId, PAIRED_URL, pairId);
    otherSubmissionCardId = await card("Gold");
    await printing(otherSubmissionCardId, SHARED_URL);
  });

  afterAll(async () => {
    await db.deleteFrom("cardSubmissions").where("id", "in", submissionIds).execute();
    await db.deleteFrom("candidateCards").where("id", "in", candidateCardIds).execute();
    await db.deleteFrom("users").where("id", "=", userId).execute();
  });

  it("shows a pending contribution and its paired side only to the contributor", async () => {
    const uploadUrl = `/media/submissions/${crypto.randomUUID()}.jpg`;
    const detailCardId = await card("Gold");
    const detailPairId = crypto.randomUUID();
    const detailPrintingId = await printing(detailCardId, uploadUrl, detailPairId);
    const otherSideUrl = `https://example.test/pending/${crypto.randomUUID()}.png`;
    const detailOtherSideId = await printing(await card("Glory"), otherSideUrl, detailPairId);
    const id = await submissions.insert({
      userId,
      provider: USER_SUBMISSION_PROVIDER,
      externalId: `pairs-${crypto.randomUUID()}`,
      candidateCardId: detailCardId,
      kind: "new_card",
      cardName: "Gold",
      cardSlug: null,
      note: null,
      proposedDiff: [],
    });
    submissionIds.push(id);

    const path = `/api/v1/card-submissions/${id}/pending`;
    const owner = createTestContext(userId)!;
    const visitor = createTestContext(crypto.randomUUID())!;
    const response = await owner.app.request(path);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      card: { name: "Gold" },
      printings: [
        {
          id: detailPrintingId,
          shortCode: "PRS-001",
          photo: "upload",
          otherSide: {
            id: detailOtherSideId,
            photo: "link",
            card: { name: "Glory" },
          },
        },
      ],
    });
    const visitorResponse = await visitor.app.request(path);
    expect(visitorResponse.status).toBe(404);

    const photoPath = `/api/v1/card-submissions/${id}/pending-photo/${detailPrintingId}`;
    const photo = await owner.app.request(photoPath);
    expect(photo.status).toBe(302);
    expect(photo.headers.get("Location")).toBe(uploadUrl);
    const linkedPhoto = await owner.app.request(
      `/api/v1/card-submissions/${id}/pending-photo/${detailOtherSideId}`,
    );
    expect(linkedPhoto.headers.get("Location")).toBe(otherSideUrl);
    const visitorPhoto = await visitor.app.request(photoPath);
    expect(visitorPhoto.status).toBe(404);

    await db
      .updateTable("cardSubmissions")
      .set({ status: "accepted", resolvedAt: new Date() })
      .where("id", "=", id)
      .execute();
    const resolvedDetail = await owner.app.request(path);
    expect(resolvedDetail.status).toBe(404);
    const resolvedPhoto = await owner.app.request(photoPath);
    expect(resolvedPhoto.status).toBe(404);
  });

  it("leaves out a paired side someone else submitted", async () => {
    const strangerPairId = crypto.randomUUID();
    const ownCard = await card("Gold");
    await printing(
      ownCard,
      `https://example.test/pending/${crypto.randomUUID()}.png`,
      strangerPairId,
    );
    const strangerSideId = await printing(
      await card("Glory", null),
      `https://example.test/pending/${crypto.randomUUID()}.png`,
      strangerPairId,
    );
    const id = await submissions.insert({
      userId,
      provider: USER_SUBMISSION_PROVIDER,
      externalId: `pairs-${crypto.randomUUID()}`,
      candidateCardId: ownCard,
      kind: "new_card",
      cardName: "Gold",
      cardSlug: null,
      note: null,
      proposedDiff: [],
    });
    submissionIds.push(id);
    const owner = createTestContext(userId)!;

    const response = await owner.app.request(`/api/v1/card-submissions/${id}/pending`);
    expect(await response.json()).toMatchObject({ printings: [{ otherSide: null }] });
    const photo = await owner.app.request(
      `/api/v1/card-submissions/${id}/pending-photo/${strangerSideId}`,
    );
    expect(photo.status).toBe(404);
  });

  it("collects the photos of both sides of a submission's pairs", async () => {
    const urls = await submissions.candidatePrintingImageUrls(ownCardId);
    expect(urls.toSorted()).toEqual([SHARED_URL, PAIRED_URL].toSorted());
  });

  it("still counts a photo another submission uses, so cleanup keeps it", async () => {
    const inUse = await submissions.candidateImageUrlsInUse([SHARED_URL, PAIRED_URL], ownCardId);
    expect([...inUse]).toEqual([SHARED_URL]);
  });

  it("finds each side's partner and the card the partner sits on", async () => {
    expect(await ingest.pairedCards(ownCardId)).toEqual([
      expect.objectContaining({ id: pairedCardId, pairedWith: ownPrintingId }),
    ]);
    expect(await ingest.pairedRows([ownPrintingId])).toEqual([
      expect.objectContaining({
        id: pairedPrintingId,
        pairedWith: ownPrintingId,
        cardName: "Glory",
      }),
    ]);
  });

  it("deletes both sides of a pair and the card the partner leaves empty", async () => {
    const pair = crypto.randomUUID();
    const cardId = await card("Gold");
    const ownId = await printing(cardId, SHARED_URL, pair);
    const sideCardId = await card("Glory");
    await printing(sideCardId, PAIRED_URL, pair);

    expect(await candidateCardsRepo(db).deleteCandidatePrinting(ownId)).toBe(true);

    const left = await db
      .selectFrom("candidateCards")
      .select("id")
      .where("id", "in", [cardId, sideCardId])
      .execute();
    expect(left.map((row) => row.id)).toEqual([cardId]);
  });

  it("leaves a card that only holds a paired side out of the card's sources", async () => {
    submissionIds.push(
      await submissions.insert({
        userId,
        provider: USER_SUBMISSION_PROVIDER,
        externalId: `pairs-${crypto.randomUUID()}`,
        candidateCardId: ownCardId,
        kind: "new_card",
        cardName: "Gold",
        cardSlug: null,
        note: null,
        proposedDiff: [],
      }),
    );

    const sources = await candidateCardsRepo(db).candidateCardsForDetail(["gold", "glory"]);
    const ids = sources.map((source) => source.id);
    expect(ids).toEqual(expect.arrayContaining([ownCardId, otherSubmissionCardId]));
    expect(ids).not.toContain(pairedCardId);
  });

  it("leaves a paired side out of the admin card list", async () => {
    const repo = candidateCardsRepo(db);
    const cards = await repo.listCandidateCardsForSourceList();
    const printings = await repo.listCandidatePrintingsForSourceList();
    expect(cards.map((row) => row.id)).toEqual(expect.arrayContaining([ownCardId]));
    expect(cards.map((row) => row.id)).not.toContain(pairedCardId);
    expect(printings.map((row) => row.candidateCardId)).not.toContain(pairedCardId);
  });
});

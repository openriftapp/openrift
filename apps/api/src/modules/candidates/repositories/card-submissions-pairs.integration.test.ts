import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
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

  async function card(name: string): Promise<string> {
    const id = await ingest.insertCandidateCard({
      provider: USER_SUBMISSION_PROVIDER,
      externalId: `pairs-${crypto.randomUUID()}`,
      name,
      normName: name.toLowerCase(),
      domains: [],
      submittedByUserId: userId,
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

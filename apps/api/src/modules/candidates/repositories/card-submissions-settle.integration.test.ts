import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDbContext, insertCards, seedTestUser } from "../../../test/integration-context.js";
import { cardSubmissionsRepo } from "./card-submissions.js";

const userId = crypto.randomUUID();
const cardId = crypto.randomUUID();
const otherCardId = crypto.randomUUID();
const NOW = new Date("2026-12-04T12:00:00Z");

const ctx = createDbContext(userId);

describe.skipIf(!ctx)("card submission settling (integration)", () => {
  const { db } = ctx!;
  const repo = cardSubmissionsRepo(db);

  async function submission(): Promise<string> {
    const row = await db
      .insertInto("cardSubmissions")
      .values({
        userId,
        provider: USER_SUBMISSION_PROVIDER,
        externalId: `settle-${crypto.randomUUID()}`,
        kind: "correction",
        cardName: "Calm Rune",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return row.id;
  }

  function read(id: string) {
    return db
      .selectFrom("cardSubmissions")
      .select(["status", "acceptedCardId", "resolvedAt"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
  }

  beforeAll(async () => {
    await seedTestUser(db, { id: userId });
    await insertCards(db, [
      { id: cardId, slug: `settle-card-${cardId}`, name: "Settle Card" },
      { id: otherCardId, slug: `settle-other-${otherCardId}`, name: "Settle Other" },
    ]);
  });

  afterAll(async () => {
    await db.deleteFrom("cardSubmissions").where("userId", "=", userId).execute();
    await db.deleteFrom("cards").where("id", "in", [cardId, otherCardId]).execute();
    await db.deleteFrom("users").where("id", "=", userId).execute();
  });

  it("credits an open submission once and keeps it pending", async () => {
    const id = await submission();

    await repo.credit(id, cardId);
    await repo.credit(id, otherCardId);

    expect(await read(id)).toEqual({ status: "pending", acceptedCardId: cardId, resolvedAt: null });
  });

  it("does not credit a settled submission", async () => {
    const id = await submission();
    await repo.resolve(id, { status: "not_applied", resolvedAt: NOW });

    await repo.credit(id, cardId);

    const row = await read(id);

    expect(row.acceptedCardId).toBeNull();
  });

  it("settles a pending submission and refuses a second settle", async () => {
    const id = await submission();
    const values = {
      status: "accepted" as const,
      resolvedAt: NOW,
      resolvedByUserId: userId,
      acceptedCardId: cardId,
    };

    expect(await repo.resolvePending(id, values)).toBe(true);
    expect(await repo.resolvePending(id, { ...values, status: "not_applied" })).toBe(false);
    expect(await read(id)).toEqual({ status: "accepted", acceptedCardId: cardId, resolvedAt: NOW });
  });
});

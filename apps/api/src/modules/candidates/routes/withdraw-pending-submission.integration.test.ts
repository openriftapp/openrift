import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestContext, seedTestUser } from "../../../test/integration-context.js";
import { cardSubmissionsRepo } from "../repositories/card-submissions.js";

const ownerId = crypto.randomUUID();
const otherId = crypto.randomUUID();
const owner = createTestContext(ownerId);
const other = createTestContext(otherId);
const base = "/api/v1/card-submissions";

function request(context: NonNullable<typeof owner>, method: string, path: string, body?: unknown) {
  return context.app.request(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe.skipIf(!owner || !other)("withdrawing a pending submission", () => {
  const author = owner!;
  const visitor = other!;
  const { db } = author;
  beforeAll(async () => {
    await seedTestUser(db, { id: ownerId });
    await seedTestUser(db, { id: otherId });
  });

  afterAll(async () => {
    await db.deleteFrom("candidateCards").where("submittedByUserId", "=", ownerId).execute();
    await db.deleteFrom("users").where("id", "in", [ownerId, otherId]).execute();
  });

  it("removes the entry and its paired staging but keeps the daily quota used", async () => {
    const created = await request(author, "POST", base, {
      slug: "withdraw-fixture",
      card: { name: "Withdraw fixture", types: ["unit"] },
      printings: [
        {
          sides: [
            { public_code: "DEMO-601/999", language: "EN", finish: "normal" },
            {
              public_code: "DEMO-602/999",
              language: "EN",
              finish: "normal",
              card: { name: "Second face fixture", types: ["unit"] },
            },
          ],
        },
      ],
      submissionNote: "Original note",
    });
    expect(created.status).toBe(200);
    const row = await db
      .selectFrom("cardSubmissions")
      .selectAll()
      .where("userId", "=", ownerId)
      .where("cardName", "=", "Withdraw fixture")
      .executeTakeFirstOrThrow();
    const path = `${base}/${row.id}`;

    const detail = await request(author, "GET", `${path}/pending`);
    expect(await detail.json()).toMatchObject({ withdrawable: true });
    const foreign = await request(visitor, "DELETE", path);
    expect(foreign.status).toBe(404);

    const results = await Promise.all([
      request(author, "DELETE", path),
      request(author, "DELETE", path),
    ]);
    expect(results.map(({ status }) => status).toSorted()).toEqual([200, 404]);

    const list = await request(author, "GET", base);
    expect(await list.json()).toMatchObject({ items: [] });
    const summary = await request(author, "GET", `${base}/summary`);
    expect(await summary.json()).toMatchObject({ pending: 0, submissions: { used: 1 } });
    const remaining = await db
      .selectFrom("candidateCards")
      .select("id")
      .where("submittedByUserId", "=", ownerId)
      .execute();
    expect(remaining).toEqual([]);
  });

  it("refuses once a reviewer has checked a side, even while the submission is pending", async () => {
    const created = await request(author, "POST", base, {
      slug: "partial-review-fixture",
      card: { name: "Partial-review fixture", types: ["unit"] },
      printings: [{ sides: [{ public_code: "DEMO-603/999", language: "EN", finish: "normal" }] }],
    });
    expect(created.status).toBe(200);
    const row = await db
      .selectFrom("cardSubmissions")
      .selectAll()
      .where("userId", "=", ownerId)
      .where("cardName", "=", "Partial-review fixture")
      .executeTakeFirstOrThrow();
    await db
      .updateTable("candidatePrintings")
      .set({ checkedAt: new Date() })
      .where("candidateCardId", "=", row.candidateCardId!)
      .execute();

    const path = `${base}/${row.id}`;
    const detail = await request(author, "GET", `${path}/pending`);
    expect(await detail.json()).toMatchObject({ withdrawable: false });
    const refused = await request(author, "DELETE", path);
    expect(refused.status).toBe(409);
  });

  it("refuses once an admin has moved the submission to another card", async () => {
    const created = await request(author, "POST", base, {
      slug: "moved-fixture",
      card: { name: "Moved fixture", types: ["unit"] },
      printings: [{ sides: [{ public_code: "DEMO-604/999", language: "EN", finish: "normal" }] }],
    });
    expect(created.status).toBe(200);
    const row = await db
      .selectFrom("cardSubmissions")
      .selectAll()
      .where("userId", "=", ownerId)
      .where("cardName", "=", "Moved fixture")
      .executeTakeFirstOrThrow();
    await cardSubmissionsRepo(db).setCard(row.id, { name: "Ekko", slug: "ekko" }, otherId);

    const path = `${base}/${row.id}`;
    const detail = await request(author, "GET", `${path}/pending`);
    expect(await detail.json()).toMatchObject({ withdrawable: false });
    const refused = await request(author, "DELETE", path);
    expect(refused.status).toBe(409);
  });
});

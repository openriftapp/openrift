import type { PendingCardSubmissionResponse } from "@openrift/shared/contracts/card-submissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestContext, seedTestUser } from "../../../test/integration-context.js";
import { readJson } from "../../../test/read-json.js";

const ownerId = crypto.randomUUID();
const otherId = crypto.randomUUID();
const owner = createTestContext(ownerId);
const other = createTestContext(otherId);
const base = "/api/v1/card-submissions";
const image = "https://example.test/first-side.png";
const newImage = "https://example.test/new-other-side.png";

function request(context: NonNullable<typeof owner>, method: string, path: string, body?: unknown) {
  return context.app.request(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe.skipIf(!owner || !other)("contributor changes before review", () => {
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

  it("revises the same entry, preserves its paired side and quota, then withdraws it", async () => {
    const created = await request(author, "POST", base, {
      slug: "before-review-fixture",
      card: { name: "Before-review fixture", types: ["unit"], might: 0 },
      printings: [
        {
          sides: [
            {
              public_code: "DEMO-601/999",
              language: "EN",
              finish: "normal",
              image_url: image,
              artist: "Uploaded artist",
            },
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
      .where("note", "=", "Original note")
      .executeTakeFirstOrThrow();
    const path = `${base}/${row.id}`;
    const detailPath = `${path}/pending`;
    const original = await request(author, "GET", detailPath);
    expect(original.status).toBe(200);
    const before = await readJson<PendingCardSubmissionResponse>(original);
    const sideId = before.printings[0]!.id;
    const update = {
      revision: 0,
      note: "Corrected note",
      card: { might: 3 },
      sides: [
        { id: sideId, printing: { artist: "Corrected artist" } },
        { id: before.printings[0]!.otherSide!.id, photo: { url: newImage } },
      ],
    };

    const forbiddenUpdate = await request(visitor, "PATCH", path, update);
    expect(forbiddenUpdate.status).toBe(404);
    const forbiddenDeletion = await request(visitor, "DELETE", path, { revision: 0 });
    expect(forbiddenDeletion.status).toBe(404);
    const invalid = await request(author, "PATCH", path, {
      ...update,
      sides: [{ id: crypto.randomUUID(), printing: { artist: "Wrong side" } }],
    });
    expect(invalid.status).toBe(400);
    const foreignUpload = await request(author, "PATCH", path, {
      ...update,
      sides: [{ id: sideId, photo: { url: `/media/submissions/${crypto.randomUUID()}.jpg` } }],
    });
    expect(foreignUpload.status).toBe(400);

    const changes = await Promise.all([
      request(author, "PATCH", path, update),
      request(author, "PATCH", path, update),
    ]);
    expect(changes.map(({ status }) => status).toSorted()).toEqual([200, 409]);
    const updated = await request(author, "GET", detailPath);
    const after = await readJson<PendingCardSubmissionResponse>(updated);
    expect(after).toMatchObject({
      revision: 1,
      editable: true,
      card: { might: 3 },
      printings: [
        {
          artist: "Corrected artist",
          photo: "link",
          otherSide: { card: { name: "Second face fixture" }, photo: "link" },
        },
      ],
    });
    const keptPhoto = await request(
      author,
      "GET",
      `${path}/pending-photo/${after.printings[0]!.id}`,
    );
    expect(keptPhoto.headers.get("location")).toBe(image);
    const replacedPhoto = await request(
      author,
      "GET",
      `${path}/pending-photo/${after.printings[0]!.otherSide!.id}`,
    );
    expect(replacedPhoto.headers.get("location")).toBe(newImage);
    const updatedLedger = await db
      .selectFrom("cardSubmissions")
      .selectAll()
      .where("id", "=", row.id)
      .executeTakeFirstOrThrow();
    expect(updatedLedger.createdAt).toEqual(row.createdAt);
    expect(updatedLedger.note).toBe("Corrected note");
    expect(updatedLedger.candidateCardId).not.toBe(row.candidateCardId);
    expect(
      await db
        .selectFrom("candidateCards")
        .select("id")
        .where("id", "=", row.candidateCardId!)
        .executeTakeFirst(),
    ).toBeUndefined();

    const gone = await request(author, "DELETE", path, { revision: 1 });
    expect(gone.status).toBe(200);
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

  it("blocks both operations when a reviewer has checked a side, even if the submission is still pending", async () => {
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
    expect(await detail.json()).toMatchObject({ editable: false });
    const update = await request(author, "PATCH", path, {
      revision: 0,
      note: null,
      card: {},
      sides: [],
    });
    expect(update.status).toBe(409);
    const deletion = await request(author, "DELETE", path, { revision: 0 });
    expect(deletion.status).toBe(409);
  });
});

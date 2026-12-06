import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type { CardSubmissionInput } from "@openrift/shared/contracts/card-submissions";
import { formatCompactUtcStamp } from "@openrift/shared/format-date";
import { beforeEach, describe, expect, it } from "vitest";

import { createTransact } from "../../../deps.js";
import { createTestContext, seedTestUser } from "../../../test/integration-context.js";
import { buildUserSubmissionCard, ingestUserSubmission } from "./ingest-user-submission.js";

// Unlike ingestCandidates, this never full-replaces the provider: two users (or one
// user twice) must coexist under the shared "usersubmission" provider.

const USER_ID = "a0000000-0022-4000-a000-000000000001";
const ctx = createTestContext(USER_ID);

function submission(slug: string, note: string | null, name?: string): CardSubmissionInput {
  return {
    slug,
    card: {
      name: name ?? `Test ${slug}`,
      types: ["unit"],
      super_types: [],
      domains: ["fury"],
      might: 2,
      energy: 1,
      power: 1,
      might_bonus: null,
      tags: [],
    },
    printings: [{ sides: [{ public_code: "US-001/100", finish: "normal", language: "EN" }] }],
    submissionNote: note,
  };
}

async function submit(
  transact: ReturnType<typeof createTransact>,
  input: CardSubmissionInput,
  now: Date,
) {
  const card = buildUserSubmissionCard(input, USER_ID, formatCompactUtcStamp(now));
  return ingestUserSubmission(transact, {
    userId: USER_ID,
    submissionNote: input.submissionNote ?? null,
    card,
    now,
  });
}

describe.skipIf(!ctx)("ingestUserSubmission integration", () => {
  const { db } = ctx!;
  const transact = createTransact(db);

  beforeEach(async () => {
    // The ledger too, not just staging: it is unique on (provider, external_id),
    // and two tests submitting the same slug within one minute mint the same id.
    await db.deleteFrom("cardSubmissions").where("userId", "=", USER_ID).execute();
    await db
      .deleteFrom("candidatePrintings")
      .where(
        "candidateCardId",
        "in",
        db
          .selectFrom("candidateCards")
          .select("id")
          .where("provider", "=", USER_SUBMISSION_PROVIDER)
          .where("submittedByUserId", "=", USER_ID),
      )
      .execute();
    await db
      .deleteFrom("candidateCards")
      .where("provider", "=", USER_SUBMISSION_PROVIDER)
      .where("submittedByUserId", "=", USER_ID)
      .execute();
  });

  it("stages a submission with submitter attribution and its printing", async () => {
    const result = await submit(
      transact,
      submission("alpha", "spotted in the OGN set list"),
      new Date(),
    );
    expect(result.status).toBe("ok");

    const rows = await db
      .selectFrom("candidateCards")
      .selectAll()
      .where("provider", "=", USER_SUBMISSION_PROVIDER)
      .where("submittedByUserId", "=", USER_ID)
      .execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe("Test alpha");
    expect(rows[0]!.submissionNote).toBe("spotted in the OGN set list");

    const printings = await db
      .selectFrom("candidatePrintings")
      .selectAll()
      .where("candidateCardId", "=", rows[0]!.id)
      .execute();
    expect(printings).toHaveLength(1);
    expect(printings[0]!.shortCode).toBe("US-001");
  });

  it("keeps earlier submissions when a new one arrives (no provider full-replace)", async () => {
    const first = await submit(transact, submission("alpha", null), new Date());
    const second = await submit(transact, submission("beta", null), new Date());
    expect(first.status).toBe("ok");
    expect(second.status).toBe("ok");

    const rows = await db
      .selectFrom("candidateCards")
      .select("name")
      .where("provider", "=", USER_SUBMISSION_PROVIDER)
      .where("submittedByUserId", "=", USER_ID)
      .execute();
    const names = rows.map((r: { name: string }) => r.name).toSorted();
    expect(names).toEqual(["Test alpha", "Test beta"]);
  });

  it("accepts a second submission for a card name that was already submitted", async () => {
    const first = await submit(transact, submission("gamma-one", null, "Test twin"), new Date());
    const second = await submit(transact, submission("gamma-two", null, "Test twin"), new Date());
    expect(first.status).toBe("ok");
    expect(second.status).toBe("ok");

    const rows = await db
      .selectFrom("candidateCards")
      .select("id")
      .where("provider", "=", USER_SUBMISSION_PROVIDER)
      .where("submittedByUserId", "=", USER_ID)
      .where("name", "=", "Test twin")
      .execute();
    expect(rows).toHaveLength(2);
  });

  it("raises the daily cap once one of the user's submissions was accepted", async () => {
    const now = new Date();
    await db
      .insertInto("cardSubmissions")
      .values(
        Array.from({ length: 60 }, (_, index) => ({
          userId: USER_ID,
          provider: USER_SUBMISSION_PROVIDER,
          externalId: `trusted-seed--${index}`,
          kind: "new_card",
          cardName: `Seed ${index}`,
          ...(index === 0 ? { status: "accepted", resolvedAt: now } : {}),
        })),
      )
      .execute();

    const result = await submit(transact, submission("trusted", null), now);
    expect(result.status).toBe("ok");
  });

  it("enforces the daily cap under concurrent submissions (advisory lock)", async () => {
    /**
     * The cap is an unexported constant: seed past any plausible limit and read the cap back
     * from the rate_limited payload.
     */
    const seedRows = (count: number, offset: number) =>
      db
        .insertInto("cardSubmissions")
        .values(
          Array.from({ length: count }, (_, index) => ({
            userId: USER_ID,
            provider: USER_SUBMISSION_PROVIDER,
            externalId: `seed--${offset + index}`,
            kind: "new_card",
            cardName: `Seed ${offset + index}`,
          })),
        )
        .execute();

    await seedRows(60, 0);
    const flooded = await submit(transact, submission("over-cap", null), new Date());
    expect(flooded.status).toBe("rate_limited");
    const limit = flooded.status === "rate_limited" ? flooded.limit : 0;
    expect(limit).toBe(50);

    await db.deleteFrom("cardSubmissions").where("userId", "=", USER_ID).execute();
    await seedRows(limit - 1, 1000);

    // Without the pg_advisory_xact_lock, all 5 concurrent submissions read the same
    // count and pass; with it they serialize and exactly one lands.
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        submit(transact, submission(`race-${index}`, null), new Date()),
      ),
    );
    const okCount = results.filter((r) => r.status === "ok").length;
    const rateLimitedCount = results.filter((r) => r.status === "rate_limited").length;
    expect(okCount).toBe(1);
    expect(rateLimitedCount).toBe(4);

    const remaining = await db
      .selectFrom("cardSubmissions")
      .select("id")
      .where("userId", "=", USER_ID)
      .execute();
    expect(remaining).toHaveLength(limit);
  });

  it("stores an image edit only on the submitter's own upload", async () => {
    const other = await seedTestUser(db);
    const ownUrl = "/media/submissions/0198f000-0000-7000-8000-0000000000a1.jpg";
    const otherUrl = "/media/submissions/0198f000-0000-7000-8000-0000000000a2.jpg";
    await db
      .insertInto("submissionUploads")
      .values([
        { url: ownUrl, userId: USER_ID, width: 600, height: 840, bytes: 4096 },
        { url: otherUrl, userId: other.id, width: 600, height: 840, bytes: 4096 },
      ])
      .execute();
    const edited = (slug: string, url: string): CardSubmissionInput => {
      const input = submission(slug, null);
      return {
        ...input,
        printings: [
          {
            sides: [
              {
                public_code: "US-001/100",
                finish: "normal",
                language: "EN",
                image_url: url,
                image_edit: { quad: null, rotation: 90 },
              },
            ],
          },
        ],
      };
    };

    try {
      const foreign = await submit(transact, edited("foreign-photo", otherUrl), new Date());
      const own = await submit(transact, edited("own-photo", ownUrl), new Date());

      expect(foreign.status).toBe("invalid");
      expect(own.status).toBe("ok");
      const rows = await db
        .selectFrom("submissionUploads")
        .select(["url", "rotation"])
        .where("url", "in", [ownUrl, otherUrl])
        .orderBy("url")
        .execute();
      expect(rows).toEqual([
        { url: ownUrl, rotation: 90 },
        { url: otherUrl, rotation: 0 },
      ]);
    } finally {
      await db.deleteFrom("submissionUploads").where("url", "in", [ownUrl, otherUrl]).execute();
      await db.deleteFrom("users").where("id", "=", other.id).execute();
    }
  });
});

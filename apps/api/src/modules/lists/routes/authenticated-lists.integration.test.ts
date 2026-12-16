import { afterAll, describe, expect, it } from "vitest";

import { CARD_FURY_UNIT, PRINTING_1 } from "../../../test/fixtures/constants.js";
import { createTestContext, req } from "../../../test/integration-context.js";
import { readJson } from "../../../test/read-json.js";
import { friendGroupsRepo } from "../../groups/repositories/friend-groups.js";
import { listsCoreRepo } from "../repositories/lists-core.js";

const USER_ID = "a0000000-0041-4000-a000-000000000001";

const ctx = createTestContext(USER_ID);

afterAll(async () => {
  if (!ctx) {
    return;
  }
  // lists cascade list_entries; copies need explicit cleanup. Copies have no
  // user_id column — they belong to a user via their collection, so scope the
  // delete to collections this user owns before removing the collections.
  await ctx.db.deleteFrom("lists").where("userId", "=", USER_ID).execute();
  await ctx.db
    .deleteFrom("copies")
    .where("collectionId", "in", (eb) =>
      eb.selectFrom("collections").select("id").where("userId", "=", USER_ID),
    )
    .execute();
  await ctx.db.deleteFrom("collections").where("userId", "=", USER_ID).execute();
});

describe.skipIf(!ctx)("Lists routes (integration)", () => {
  const { app, db } = ctx!;

  async function createList(
    name: string,
    intent: "wish" | "trade" | "organize",
    kind: "card" | "printing" | "copy",
  ): Promise<string> {
    const res = await app.fetch(req("POST", "/lists", { name, intent, kind }));
    expect(res.status).toBe(201);
    const json = (await readJson(res)) as { id: string };
    return json.id;
  }

  async function createCopy(): Promise<string> {
    const collection = await db
      .insertInto("collections")
      .values({
        userId: USER_ID,
        name: `Test binder ${Date.now()}-${Math.random()}`,
        isInbox: false,
        sortOrder: 1,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    const copy = await db
      .insertInto("copies")
      .values({
        collectionId: collection.id,
        printingId: PRINTING_1.id,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return copy.id;
  }

  describe("POST /lists", () => {
    it("creates a list for each allowed intent × kind combo", async () => {
      const combos = [
        { intent: "wish", kind: "card" },
        { intent: "wish", kind: "printing" },
        { intent: "trade", kind: "copy" },
        { intent: "organize", kind: "card" },
        { intent: "organize", kind: "printing" },
        { intent: "organize", kind: "copy" },
      ] as const;
      for (const { intent, kind } of combos) {
        const res = await app.fetch(
          req("POST", "/lists", { name: `New ${intent}/${kind}`, intent, kind }),
        );
        expect(res.status).toBe(201);
        const json = (await readJson(res)) as { intent: string; kind: string; isPublic: boolean };
        expect(json.intent).toBe(intent);
        expect(json.kind).toBe(kind);
        expect(json.isPublic).toBe(false);
      }
    });

    it("rejects wish + copy (disallowed combo)", async () => {
      const res = await app.fetch(
        req("POST", "/lists", { name: "Bad", intent: "wish", kind: "copy" }),
      );
      expect(res.status).toBe(400);
    });

    it("rejects trade + card (disallowed combo)", async () => {
      const res = await app.fetch(
        req("POST", "/lists", { name: "Bad", intent: "trade", kind: "card" }),
      );
      expect(res.status).toBe(400);
    });

    it("returns 400 on missing kind", async () => {
      const res = await app.fetch(req("POST", "/lists", { name: "No kind", intent: "wish" }));
      expect(res.status).toBe(400);
    });

    it("returns 400 on unknown intent", async () => {
      const res = await app.fetch(
        req("POST", "/lists", { name: "Bad", intent: "barter", kind: "card" }),
      );
      expect(res.status).toBe(400);
    });

    it("creates every new list private — no group is auto-shared (opt-in, ADR-013)", async () => {
      const repo = friendGroupsRepo(db);
      const group = await repo.createWithOwner(
        {
          slug: `lst-int-${Date.now().toString(36)}`,
          name: "Lists Integration Group",
          description: null,
          code: null,
        },
        USER_ID,
      );
      try {
        const wishId = await createList("Private wants", "wish", "card");
        const organizeId = await createList("Private binder", "organize", "card");

        const shares = await repo.listSharesForGroup(group.id);
        const sharedListIds = new Set(shares.map((row) => row.listId));
        expect(sharedListIds.has(wishId)).toBe(false);
        expect(sharedListIds.has(organizeId)).toBe(false);
      } finally {
        // Lists are cleaned in afterAll.
        await db.deleteFrom("friendGroups").where("id", "=", group.id).execute();
      }
    });
  });

  describe("GET /lists", () => {
    it("returns all lists for the user", async () => {
      const res = await app.fetch(req("GET", "/lists"));
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { items: { intent: string; kind: string }[] };
      expect(Array.isArray(json.items)).toBe(true);
      expect(json.items.length).toBeGreaterThanOrEqual(3);
      for (const item of json.items) {
        expect(["wish", "trade", "organize"]).toContain(item.intent);
        expect(["card", "printing", "copy"]).toContain(item.kind);
      }
    });

    it("filters by intent", async () => {
      const res = await app.fetch(req("GET", "/lists?intent=trade"));
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { items: { intent: string }[] };
      expect(json.items.every((l) => l.intent === "trade")).toBe(true);
    });
  });

  describe("PATCH /lists/:id", () => {
    it("renames a list", async () => {
      const id = await createList("Before", "wish", "card");
      const res = await app.fetch(req("PATCH", `/lists/${id}`, { name: "After" }));
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { name: string };
      expect(json.name).toBe("After");
    });

    it("returns 404 for a list that doesn't exist", async () => {
      const res = await app.fetch(
        req("PATCH", `/lists/a0000000-9999-4000-a000-000000000099`, { name: "X" }),
      );
      expect(res.status).toBe(404);
    });
  });

  describe("PATCH /lists/:id rules version", () => {
    const tradeRule = (collectionIds: string[] | null = null) => ({
      kind: "trade",
      filter: {},
      collectionIds,
      keepPerCard: { mode: "fixed", n: 0 },
      keepCopyIds: [],
    });

    async function rulesVersionOf(id: string): Promise<number> {
      const detail = (await readJson(await app.fetch(req("GET", `/lists/${id}`)))) as {
        list: { rulesVersion: number };
      };
      return detail.list.rulesVersion;
    }

    function saveRules(id: string, rules: unknown[], expectedRulesVersion: number) {
      return app.fetch(
        req("PATCH", `/lists/${id}`, { rules, ruleCombine: null, expectedRulesVersion }),
      );
    }

    async function saveStatus(id: string, rules: unknown[], expectedRulesVersion?: number) {
      const res = await saveRules(id, rules, expectedRulesVersion ?? (await rulesVersionOf(id)));
      return res.status;
    }

    it("refuses the second of two saves made from the same version", async () => {
      const id = await createList("Two tabs", "organize", "copy");
      const version = await rulesVersionOf(id);

      expect(await saveStatus(id, [tradeRule()], version)).toBe(200);
      const stale = await saveRules(id, [], version);

      expect(stale.status).toBe(412);
      const json = (await readJson(stale)) as {
        code: string;
        data: { rules: unknown[]; rulesVersion: number };
      };
      expect(json.code).toBe("PRECONDITION_FAILED");
      expect(json.data.rules).toHaveLength(1);
      expect(json.data.rulesVersion).toBe(version + 1);
      expect(await rulesVersionOf(id)).toBe(version + 1);
    });

    it("refuses a save from before a rules drop", async () => {
      const id = await createList("Drop then save", "organize", "copy");
      expect(await saveStatus(id, [tradeRule()])).toBe(200);
      const version = await rulesVersionOf(id);
      const copyId = await createCopy();

      const dropped = await app.fetch(req("POST", `/lists/${id}/rules/drop`, { copyId }));
      expect(dropped.status).toBe(200);

      expect(await saveStatus(id, [tradeRule()], version)).toBe(412);
    });

    it("refuses a save from before a collection left the rules", async () => {
      const id = await createList("Collection cleanup", "organize", "copy");
      const collection = await db
        .insertInto("collections")
        .values({
          userId: USER_ID,
          name: `Cleanup binder ${Date.now()}`,
          isInbox: false,
          sortOrder: 1,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      expect(await saveStatus(id, [tradeRule([collection.id])])).toBe(200);
      const version = await rulesVersionOf(id);

      await listsCoreRepo(db).removeCollectionFromRules(USER_ID, collection.id);

      expect(await rulesVersionOf(id)).toBe(version + 1);
      expect(await saveStatus(id, [tradeRule([collection.id])], version)).toBe(412);
    });

    it("leaves the rules version alone on a rename", async () => {
      const id = await createList("Rename only", "organize", "copy");
      const version = await rulesVersionOf(id);

      const renamed = await app.fetch(req("PATCH", `/lists/${id}`, { name: "Renamed" }));
      expect(renamed.status).toBe(200);

      expect(await rulesVersionOf(id)).toBe(version);
    });
  });

  describe("GET /lists/:id with a copy key in a trade rule", () => {
    it("offers only the copies whose own condition matches", async () => {
      const collection = await db
        .insertInto("collections")
        .values({
          userId: USER_ID,
          name: `Condition binder ${Date.now()}`,
          isInbox: false,
          sortOrder: 1,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
      const [nearMint] = await db
        .insertInto("copies")
        .values([
          { collectionId: collection.id, printingId: PRINTING_1.id, condition: "near-mint" },
          { collectionId: collection.id, printingId: PRINTING_1.id, condition: "played" },
        ])
        .returning("id")
        .execute();
      const id = await createList("Near mint only", "trade", "copy");
      const rule = {
        kind: "trade",
        filter: { search: "cond:nm" },
        collectionIds: [collection.id],
        keepPerCard: { mode: "fixed", n: 0 },
        keepCopyIds: [],
      };
      const patched = await app.fetch(
        req("PATCH", `/lists/${id}`, { rules: [rule], expectedRulesVersion: 0 }),
      );
      expect(patched.status).toBe(200);

      const detail = (await readJson(await app.fetch(req("GET", `/lists/${id}`)))) as {
        entries: { copyId?: string }[];
      };
      expect(detail.entries.map((entry) => entry.copyId)).toEqual([nearMint?.id]);
    });
  });

  describe("POST /lists/:id/rules/drop", () => {
    it("keeps both pins from two concurrent drops", async () => {
      const id = await createList("Binder sort", "organize", "copy");
      const rule = {
        kind: "trade",
        filter: {},
        collectionIds: null,
        keepPerCard: { mode: "fixed", n: 0 },
        keepCopyIds: [],
      };
      const patched = await app.fetch(
        req("PATCH", `/lists/${id}`, { rules: [rule], expectedRulesVersion: 0 }),
      );
      expect(patched.status).toBe(200);
      const [copyA, copyB] = [await createCopy(), await createCopy()];

      const responses = await Promise.all(
        [copyA, copyB].map(async (copyId) =>
          app.fetch(req("POST", `/lists/${id}/rules/drop`, { copyId })),
        ),
      );
      expect(responses.map((res) => res.status)).toEqual([200, 200]);

      const detail = (await readJson(await app.fetch(req("GET", `/lists/${id}`)))) as {
        list: { rules: { keepCopyIds: string[] }[] };
      };
      expect(detail.list.rules[0]?.keepCopyIds.toSorted()).toEqual([copyA, copyB].toSorted());
    });
  });

  describe("DELETE /lists/:id", () => {
    it("deletes a list", async () => {
      const id = await createList("Doomed", "organize", "card");
      const res = await app.fetch(req("DELETE", `/lists/${id}`));
      expect(res.status).toBe(204);
    });

    it("returns 404 when deleting a missing list", async () => {
      const res = await app.fetch(req("DELETE", `/lists/a0000000-9999-4000-a000-000000000099`));
      expect(res.status).toBe(404);
    });
  });

  describe("POST /lists/:id/entries", () => {
    it("adds a card-kind entry to a card-kind list", async () => {
      const id = await createList("Card entries", "wish", "card");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries`, { cardId: CARD_FURY_UNIT.id }),
      );
      expect(res.status).toBe(201);
      const json = (await readJson(res)) as { kind: string; cardId: string | null };
      expect(json.kind).toBe("card");
      expect(json.cardId).toBe(CARD_FURY_UNIT.id);
    });

    it("rejects a printing in a card-kind list", async () => {
      const id = await createList("Card list, printing input", "wish", "card");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries`, { printingId: PRINTING_1.id }),
      );
      expect(res.status).toBe(400);
    });

    it("adds a printing-kind entry to a printing-kind list", async () => {
      const id = await createList("Printing entries", "wish", "printing");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries`, { printingId: PRINTING_1.id, quantity: 2 }),
      );
      expect(res.status).toBe(201);
      const json = (await readJson(res)) as { quantity: number; kind: string };
      expect(json.kind).toBe("printing");
      expect(json.quantity).toBe(2);
    });

    it("adds a copy-kind entry only when the copy belongs to the user", async () => {
      const copyId = await createCopy();
      const id = await createList("Copy entries", "trade", "copy");
      const res = await app.fetch(req("POST", `/lists/${id}/entries`, { copyId }));
      expect(res.status).toBe(201);
    });

    it("returns 404 when the copyId is not owned by the caller", async () => {
      const id = await createList("Foreign copy", "trade", "copy");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries`, { copyId: "550e8400-e29b-41d4-a716-446655440099" }),
      );
      expect(res.status).toBe(404);
    });

    it("returns 400 when no target is provided", async () => {
      const id = await createList("No target", "wish", "card");
      const res = await app.fetch(req("POST", `/lists/${id}/entries`, {}));
      expect(res.status).toBe(400);
    });
  });

  describe("POST /lists/:id/entries/bulk", () => {
    it("reports added/skipped for a copy-kind list", async () => {
      const copyId = await createCopy();
      const id = await createList("Bulk copy", "trade", "copy");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries/bulk`, {
          entries: [{ copyId }, { copyId: "550e8400-e29b-41d4-a716-446655440099" }],
        }),
      );
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { added: number; skipped: number };
      expect(json.added).toBe(1);
      expect(json.skipped).toBe(1);
    });

    it("rejects a bulk batch with mixed targets when the list is single-kind", async () => {
      const id = await createList("Mixed", "wish", "card");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries/bulk`, {
          entries: [{ cardId: CARD_FURY_UNIT.id }, { printingId: PRINTING_1.id }],
        }),
      );
      expect(res.status).toBe(400);
    });
  });

  describe("POST /lists/:id/entries/from-copies", () => {
    it("inserts copy entries on a copy-kind list", async () => {
      const copyId = await createCopy();
      const id = await createList("From-copies copy", "trade", "copy");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries/from-copies`, { copyIds: [copyId] }),
      );
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { added: number; skipped: number };
      expect(json.added).toBe(1);
      expect(json.skipped).toBe(0);
    });

    it("derives a card entry from a copy on a card-kind list", async () => {
      const copyId = await createCopy();
      const id = await createList("From-copies card", "wish", "card");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries/from-copies`, { copyIds: [copyId] }),
      );
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { added: number; skipped: number };
      expect(json.added).toBe(1);

      const detailRes = await app.fetch(req("GET", `/lists/${id}`));
      const detail = (await readJson(detailRes)) as { entries: { kind: string }[] };
      expect(detail.entries[0]?.kind).toBe("card");
    });

    it("treats non-owned copies as skipped", async () => {
      const id = await createList("Non-owned", "wish", "card");
      const res = await app.fetch(
        req("POST", `/lists/${id}/entries/from-copies`, {
          copyIds: ["550e8400-e29b-41d4-a716-446655440099"],
        }),
      );
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as { added: number; skipped: number };
      expect(json.added).toBe(0);
      expect(json.skipped).toBe(1);
    });
  });

  describe("POST /lists/:id/entries/move", () => {
    it("moves a card entry between two same-kind same-intent lists", async () => {
      const source = await createList("Move source", "wish", "card");
      const dest = await createList("Move dest", "wish", "card");
      const createRes = await app.fetch(
        req("POST", `/lists/${source}/entries`, { cardId: CARD_FURY_UNIT.id, quantity: 3 }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const moveRes = await app.fetch(
        req("POST", `/lists/${source}/entries/move`, {
          toListId: dest,
          entryIds: [created.id],
        }),
      );
      expect(moveRes.status).toBe(200);
      const moved = (await readJson(moveRes)) as { moved: number; merged: number };
      expect(moved).toEqual({ moved: 1, merged: 0 });

      const sourceRes = await app.fetch(req("GET", `/lists/${source}`));
      const sourceDetail = (await readJson(sourceRes)) as { entries: unknown[] };
      expect(sourceDetail.entries).toHaveLength(0);

      const destRes = await app.fetch(req("GET", `/lists/${dest}`));
      const destDetail = (await readJson(destRes)) as {
        entries: { kind: string; quantity: number }[];
      };
      expect(destDetail.entries).toHaveLength(1);
      expect(destDetail.entries[0]).toMatchObject({ kind: "card", quantity: 3 });
    });

    it("applies a double-clicked merge move once", async () => {
      const source = await createList("Move twice source", "wish", "card");
      const dest = await createList("Move twice dest", "wish", "card");
      await app.fetch(
        req("POST", `/lists/${dest}/entries`, { cardId: CARD_FURY_UNIT.id, quantity: 2 }),
      );
      const createRes = await app.fetch(
        req("POST", `/lists/${source}/entries`, { cardId: CARD_FURY_UNIT.id, quantity: 3 }),
      );
      const created = (await readJson(createRes)) as { id: string };
      const body = { toListId: dest, entryIds: [created.id] };

      const responses = await Promise.all([
        app.fetch(req("POST", `/lists/${source}/entries/move`, body)),
        app.fetch(req("POST", `/lists/${source}/entries/move`, body)),
      ]);

      expect(responses.map((res) => res.status)).toEqual([200, 200]);
      const destRes = await app.fetch(req("GET", `/lists/${dest}`));
      const destDetail = (await readJson(destRes)) as { entries: { quantity: number }[] };
      expect(destDetail.entries.map((entry) => entry.quantity)).toEqual([5]);
    });

    it("merges quantities when the destination already has an entry for the same card", async () => {
      const source = await createList("Move merge source", "wish", "card");
      const dest = await createList("Move merge dest", "wish", "card");
      await app.fetch(
        req("POST", `/lists/${dest}/entries`, { cardId: CARD_FURY_UNIT.id, quantity: 2 }),
      );
      const createRes = await app.fetch(
        req("POST", `/lists/${source}/entries`, { cardId: CARD_FURY_UNIT.id, quantity: 3 }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const moveRes = await app.fetch(
        req("POST", `/lists/${source}/entries/move`, {
          toListId: dest,
          entryIds: [created.id],
        }),
      );
      expect(moveRes.status).toBe(200);
      expect(await readJson(moveRes)).toEqual({ moved: 1, merged: 1 });

      const destRes = await app.fetch(req("GET", `/lists/${dest}`));
      const destDetail = (await readJson(destRes)) as { entries: { quantity: number }[] };
      expect(destDetail.entries).toHaveLength(1);
      expect(destDetail.entries[0]?.quantity).toBe(5);
    });

    it("rejects moves to a different kind", async () => {
      const source = await createList("Kind source", "wish", "card");
      const dest = await createList("Kind dest", "wish", "printing");
      const createRes = await app.fetch(
        req("POST", `/lists/${source}/entries`, { cardId: CARD_FURY_UNIT.id }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const res = await app.fetch(
        req("POST", `/lists/${source}/entries/move`, {
          toListId: dest,
          entryIds: [created.id],
        }),
      );
      expect(res.status).toBe(400);
    });

    it("moves to a list with a different intent", async () => {
      const source = await createList("Intent source", "wish", "card");
      const dest = await createList("Intent dest", "organize", "card");
      const createRes = await app.fetch(
        req("POST", `/lists/${source}/entries`, { cardId: CARD_FURY_UNIT.id }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const res = await app.fetch(
        req("POST", `/lists/${source}/entries/move`, {
          toListId: dest,
          entryIds: [created.id],
        }),
      );
      expect(res.status).toBe(200);
      expect(await readJson(res)).toEqual({ moved: 1, merged: 0 });

      const destRes = await app.fetch(req("GET", `/lists/${dest}`));
      const destDetail = (await readJson(destRes)) as { entries: { kind: string }[] };
      expect(destDetail.entries).toHaveLength(1);
      expect(destDetail.entries[0]).toMatchObject({ kind: "card" });
    });

    it("rejects moves where source and destination are the same list", async () => {
      const list = await createList("Self move", "wish", "card");
      const createRes = await app.fetch(
        req("POST", `/lists/${list}/entries`, { cardId: CARD_FURY_UNIT.id }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const res = await app.fetch(
        req("POST", `/lists/${list}/entries/move`, {
          toListId: list,
          entryIds: [created.id],
        }),
      );
      expect(res.status).toBe(400);
    });
  });

  describe("GET /lists/:id", () => {
    it("returns the list (with kind) and enriched entries", async () => {
      const id = await createList("Detail", "wish", "card");
      await app.fetch(req("POST", `/lists/${id}/entries`, { cardId: CARD_FURY_UNIT.id }));
      const res = await app.fetch(req("GET", `/lists/${id}`));
      expect(res.status).toBe(200);
      const json = (await readJson(res)) as {
        list: { id: string; kind: string };
        entries: { kind: string; cardName: string }[];
      };
      expect(json.list.id).toBe(id);
      expect(json.list.kind).toBe("card");
      expect(json.entries).toHaveLength(1);
      expect(json.entries[0]?.kind).toBe("card");
      expect(json.entries[0]?.cardName.length).toBeGreaterThan(0);
    });
  });

  describe("PATCH/DELETE /lists/:id/entries/:itemId", () => {
    it("updates the quantity and then deletes the entry", async () => {
      const id = await createList("Entry ops", "wish", "card");
      const createRes = await app.fetch(
        req("POST", `/lists/${id}/entries`, { cardId: CARD_FURY_UNIT.id }),
      );
      const created = (await readJson(createRes)) as { id: string };

      const patchRes = await app.fetch(
        req("PATCH", `/lists/${id}/entries/${created.id}`, { quantity: 4 }),
      );
      expect(patchRes.status).toBe(200);
      const patched = (await readJson(patchRes)) as { quantity: number };
      expect(patched.quantity).toBe(4);

      const deleteRes = await app.fetch(req("DELETE", `/lists/${id}/entries/${created.id}`));
      expect(deleteRes.status).toBe(204);
    });
  });

  describe("Share flow", () => {
    it("share generates a token and flips isPublic; unshare clears both", async () => {
      const id = await createList("Shareable", "organize", "card");

      const shareRes = await app.fetch(req("POST", `/lists/${id}/share`));
      expect(shareRes.status).toBe(200);
      const shareBody = (await readJson(shareRes)) as { shareToken: string; isPublic: boolean };
      expect(shareBody.isPublic).toBe(true);
      expect(shareBody.shareToken.length).toBeGreaterThan(0);

      const publicRes = await app.fetch(req("GET", `/lists/share/${shareBody.shareToken}`));
      expect(publicRes.status).toBe(200);
      const publicBody = (await readJson(publicRes)) as { list: { kind: string } };
      expect(publicBody.list.kind).toBe("card");

      const unshareRes = await app.fetch(req("DELETE", `/lists/${id}/share`));
      expect(unshareRes.status).toBe(204);

      const after = await app.fetch(req("GET", `/lists/share/${shareBody.shareToken}`));
      expect(after.status).toBe(404);
    });

    it("re-sharing an already-shared list is idempotent (same token, no churn)", async () => {
      const id = await createList("Idempotent share", "organize", "card");

      const first = await app.fetch(req("POST", `/lists/${id}/share`));
      expect(first.status).toBe(200);
      const firstBody = (await readJson(first)) as { shareToken: string; isPublic: boolean };
      expect(firstBody.shareToken.length).toBeGreaterThan(0);
      expect(firstBody.isPublic).toBe(true);

      const second = await app.fetch(req("POST", `/lists/${id}/share`));
      expect(second.status).toBe(200);
      const secondBody = (await readJson(second)) as { shareToken: string; isPublic: boolean };
      expect(secondBody.shareToken).toBe(firstBody.shareToken);
      expect(secondBody.isPublic).toBe(true);

      const publicRes = await app.fetch(req("GET", `/lists/share/${firstBody.shareToken}`));
      expect(publicRes.status).toBe(200);
    });

    it("GET /share reflects unshared then shared state for an owned list", async () => {
      const id = await createList("Share state", "organize", "card");

      const unshared = await app.fetch(req("GET", `/lists/${id}/share`));
      expect(unshared.status).toBe(200);
      const unsharedBody = (await readJson(unshared)) as {
        shareToken: string | null;
        isPublic: boolean;
      };
      expect(unsharedBody.shareToken).toBeNull();
      expect(unsharedBody.isPublic).toBe(false);

      const shareRes = await app.fetch(req("POST", `/lists/${id}/share`));
      const shareBody = (await readJson(shareRes)) as { shareToken: string };

      const shared = await app.fetch(req("GET", `/lists/${id}/share`));
      expect(shared.status).toBe(200);
      const sharedBody = (await readJson(shared)) as { shareToken: string; isPublic: boolean };
      expect(sharedBody.shareToken).toBe(shareBody.shareToken);
      expect(sharedBody.isPublic).toBe(true);
    });

    it("GET /share 404s for a list the caller doesn't own", async () => {
      // A random list id that doesn't belong to USER_ID.
      const res = await app.fetch(req("GET", `/lists/${USER_ID}/share`));
      expect(res.status).toBe(404);
    });
  });

  describe("reliability hardening", () => {
    it("strips trade prefs from a PATCH on an organize list instead of 500ing (F6)", async () => {
      const id = await createList("Organize F6", "organize", "card");
      const res = await app.fetch(
        req("PATCH", `/lists/${id}`, {
          name: "Organize F6 renamed",
          tradeDefaults: { pricePref: "cm_lowest", priceAbsoluteCents: null, tradeType: "cards" },
        }),
      );
      expect(res.status).toBe(200);
      const row = await db
        .selectFrom("lists")
        .select(["name", "defaultPricePref"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
      expect(row.name).toBe("Organize F6 renamed");
      expect(row.defaultPricePref).toBeNull();
    });

    it("returns 409 (not 500) on a duplicate single entry add (F7)", async () => {
      const id = await createList("Dup F7", "wish", "card");
      const body = { cardId: CARD_FURY_UNIT.id };
      const first = await app.fetch(req("POST", `/lists/${id}/entries`, body));
      expect(first.status).toBe(201);
      const second = await app.fetch(req("POST", `/lists/${id}/entries`, body));
      expect(second.status).toBe(409);
    });
  });
});

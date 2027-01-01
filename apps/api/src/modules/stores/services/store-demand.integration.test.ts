import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos } from "../../../deps.js";
import { PRINTING_1 } from "../../../test/fixtures/constants.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import { loadOfferers, loadStoreDemand } from "./store-demand.js";

const ownerId = crypto.randomUUID();
const playerId = crypto.randomUUID();
const ctx = createDbContext(ownerId);

describe.skipIf(!ctx)("store demand (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const store = { id: "", name: "SDV Hexgate" };
  const group = { id: "", slug: `sdv-${ownerId.slice(0, 8)}` };
  let orgId = "";
  let cardId = "";

  const shareList = async (intent: "wish" | "trade", kind: "card" | "copy") => {
    const list = await repos.lists.create({
      userId: playerId,
      name: `SDV ${intent}`,
      intent,
      kind,
      rules: [],
      ruleCombine: null,
      defaultPricePref: null,
      defaultPriceAbsoluteCents: null,
      defaultTradeType: null,
      currency: null,
    });
    await repos.friendGroups.share(group.id, list.id, playerId);
    return list.id;
  };

  beforeAll(async () => {
    await seedTestUser(db, { id: ownerId });
    await seedTestUser(db, { id: playerId });
    const org = await repos.organizations.create({
      slug: `sdv-${ownerId}`,
      name: store.name,
      ownerUserId: ownerId,
    });
    orgId = org.id;
    const row = await db
      .insertInto("stores")
      .values({ slug: `sdv-${ownerId}`, name: store.name })
      .returning("id")
      .executeTakeFirstOrThrow();
    store.id = row.id;
    await repos.storeProfiles.setOwner(store.id, orgId);
    const created = await repos.storeGroups.create(store.id, {
      name: "SDV Zaun",
      slug: group.slug,
      description: null,
      code: null,
      isOpen: true,
    });
    group.id = created.id;
    await db
      .insertInto("friendGroupMembers")
      .values({ groupId: group.id, userId: playerId, role: "member" })
      .execute();
    const face = await db
      .selectFrom("printings as p")
      .innerJoin("faces as f", "f.id", "p.face1Id")
      .select("f.cardId")
      .where("p.id", "=", PRINTING_1.id)
      .executeTakeFirstOrThrow();
    ({ cardId } = face);
  });

  afterAll(async () => {
    await db.deleteFrom("friendGroups").where("id", "=", group.id).execute();
    await db.deleteFrom("stores").where("id", "=", store.id).execute();
    await repos.organizations.deleteById(orgId);
    await db.deleteFrom("users").where("id", "in", [ownerId, playerId]).execute();
  });

  it("counts what members want and offer in the group at once when the store made it", async () => {
    const wishId = await shareList("wish", "card");
    const entry = { cardId: null, printingId: null, copyId: null, tradeType: null };
    const noPrice = { pricePref: null, priceAbsoluteCents: null };
    await repos.lists.bulkCreateEntries("card", [
      { ...entry, ...noPrice, listId: wishId, userId: playerId, kind: "card", cardId, quantity: 3 },
    ]);
    const tradeId = await shareList("trade", "copy");
    const box = await repos.collections.create({
      userId: playerId,
      name: "SDV box",
      description: null,
      groupId: null,
      isInbox: false,
      sortOrder: 1,
    });
    const [copy] = await repos.copies.insertBatch([
      { printingId: PRINTING_1.id, collectionId: box.id },
    ]);
    await repos.lists.bulkCreateEntries("copy", [
      {
        ...entry,
        ...noPrice,
        listId: tradeId,
        userId: playerId,
        kind: "copy",
        copyId: copy!.id,
        quantity: 1,
      },
    ]);

    const demand = await loadStoreDemand(repos, store, true);
    expect(demand).toMatchObject({ groupCount: 1, upcoming: [] });
    expect(demand.wanted).toEqual([
      expect.objectContaining({ cardId, players: 1, copies: 3, isNew: true }),
    ]);
    expect(demand.offered).toEqual([
      expect.objectContaining({
        cardId,
        players: 1,
        copies: 1,
        versions: [{ printingId: PRINTING_1.id, isLimited: false, players: 1, copies: 1 }],
      }),
    ]);
    const { items } = await loadOfferers(repos, store.id, cardId);
    expect(items.map((item) => [item.userId, item.lists])).toEqual([[playerId, ["SDV trade"]]]);
  });

  it("shows nothing without Store Pro, and nothing of a group before its day", async () => {
    expect(await loadStoreDemand(repos, store, false)).toMatchObject({ wanted: [], offered: [] });
    await db
      .updateTable("friendGroups")
      .set({ demandFrom: "2999-01-01" })
      .where("id", "=", group.id)
      .execute();
    expect(await loadStoreDemand(repos, store, true)).toMatchObject({
      groupCount: 0,
      upcoming: [{ name: "SDV Zaun", from: "2999-01-01" }],
      wanted: [],
      offered: [],
    });
    expect(await loadOfferers(repos, store.id, cardId)).toEqual({ items: [] });
  });

  it("tells members of the group which store sees the demand", async () => {
    const [row] = await repos.friendGroups.listGroupsForUser(playerId);
    expect(row).toMatchObject({ storeName: store.name, demandFrom: "2999-01-01" });
  });

  it("adds up how often the view is used each day", async () => {
    await repos.storeUsage.record(store.id, "2027-01-01", "demand-open");
    await repos.storeUsage.record(store.id, "2027-01-01", "demand-open");
    await repos.storeUsage.record(store.id, "2027-01-02", "demand-open");
    expect(await repos.storeUsage.since(store.id, "2027-01-01")).toEqual([
      { action: "demand-open", days: 2, count: 3 },
    ]);
  });
});

import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CARDS, PRINTING_1 } from "../../../test/fixtures/constants.js";
import {
  createDbContext,
  deletePrintingsById,
  insertPrintings,
  seedTestUser,
} from "../../../test/integration-context.js";
import { friendGroupsRepo } from "../../groups/repositories/friend-groups.js";
import { marketplaceRepo } from "../../marketplace/repositories/marketplace.js";

const userId = crypto.randomUUID();
const memberId = crypto.randomUUID();
const normalPrintingId = crypto.randomUUID();
const ctPrintingId = crypto.randomUUID();

const ctx = createDbContext(userId);

describe.skipIf(!ctx)("collection value history (integration)", () => {
  const { db } = ctx!;
  const repo = marketplaceRepo(db);

  const friendGroups = friendGroupsRepo(db);
  const mpTcg = "tcgplayer" as const;
  const tcgGroupId = 80_101;
  const ctGroupId = 80_102;

  let collectionId = "";
  let groupCollectionId = "";
  let sharedBoxId = "";
  let groupId = "";

  function dayOffset(daysAgo: number): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - daysAgo);
    return d;
  }

  beforeAll(async () => {
    const seedPrinting = await db
      .selectFrom("faces")
      .select(["cardId", "setId", "artist"])
      .where("id", "=", PRINTING_1.id)
      .executeTakeFirstOrThrow();

    await insertPrintings(
      db,
      [
        { id: normalPrintingId, shortCode: "VH-001", publicCode: "VH-001/002" },
        { id: ctPrintingId, shortCode: "VH-002", publicCode: "VH-002/002" },
      ].map((p) => ({
        ...p,
        cardId: seedPrinting.cardId,
        setId: seedPrinting.setId,
        artist: seedPrinting.artist,
        rarity: "common",
        artVariant: "normal",
        isSigned: false,
        finish: "normal",
        size: "standard",
        language: "EN",
      })),
    );

    await seedTestUser(db, { id: userId });

    const collection = await db
      .insertInto("collections")
      .values({ userId, name: "Value History Binder", isInbox: false, sortOrder: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    collectionId = collection.id;

    await db
      .insertInto("marketplaceGroups")
      .values([
        {
          marketplace: mpTcg,
          groupId: tcgGroupId,
          name: "VH TCG",
          abbreviation: null,
        },
        { marketplace: "cardtrader", groupId: ctGroupId, name: "VH CT", abbreviation: null },
      ])
      .onConflict((oc) => oc.columns(["marketplace", "groupId"]).doNothing())
      .execute();

    const skuRows = await db
      .insertInto("marketplaceProducts")
      .values([
        {
          marketplace: mpTcg,
          groupId: tcgGroupId,
          externalId: 91_001,
          productName: "VH Normal",
          finish: "normal",
          language: null,
        },
        {
          marketplace: mpTcg,
          groupId: tcgGroupId,
          externalId: 91_001,
          productName: "VH Normal",
          finish: "foil",
          language: null,
        },
        {
          marketplace: "cardtrader",
          groupId: ctGroupId,
          externalId: 91_002,
          productName: "VH CardTrader",
          finish: "normal",
          language: "EN",
        },
      ])
      .returning(["id", "finish", "marketplace"])
      .execute();

    const cheapSku = skuRows.find((r) => r.marketplace === mpTcg && r.finish === "normal")!;
    const bogusSku = skuRows.find((r) => r.marketplace === mpTcg && r.finish === "foil")!;
    const ctSku = skuRows.find((r) => r.marketplace === "cardtrader")!;

    await db
      .insertInto("marketplaceProductVariants")
      .values([
        { marketplaceProductId: cheapSku.id, printingId: normalPrintingId },
        { marketplaceProductId: bogusSku.id, printingId: normalPrintingId },
        { marketplaceProductId: ctSku.id, printingId: ctPrintingId },
      ])
      .execute();

    await db
      .insertInto("marketplaceProductPrices")
      .values([
        { marketplaceProductId: cheapSku.id, recordedAt: dayOffset(3), marketCents: 100 },
        { marketplaceProductId: cheapSku.id, recordedAt: dayOffset(0), marketCents: 100 },
        { marketplaceProductId: bogusSku.id, recordedAt: dayOffset(3), marketCents: 10_000 },
        { marketplaceProductId: bogusSku.id, recordedAt: dayOffset(0), marketCents: 10_000 },
        {
          marketplaceProductId: ctSku.id,
          recordedAt: dayOffset(3),
          lowCents: 800,
          zeroLowCents: 250,
        },
        { marketplaceProductId: ctSku.id, recordedAt: dayOffset(0), lowCents: 900 },
      ])
      .execute();

    const copyRows = await db
      .insertInto("copies")
      .values([
        { printingId: normalPrintingId, collectionId },
        { printingId: normalPrintingId, collectionId },
        { printingId: ctPrintingId, collectionId },
      ])
      .returning(["id", "printingId"])
      .execute();

    await db
      .insertInto("collectionEvents")
      .values(
        copyRows.map((copy) => ({
          userId,
          action: "added" as const,
          printingId: copy.printingId,
          copyId: copy.id,
          toCollectionId: collectionId,
          toCollectionName: "Value History Binder",
          createdAt: dayOffset(3),
        })),
      )
      .execute();

    await db
      .insertInto("collectionEvents")
      .values({
        userId,
        action: "removed" as const,
        printingId: normalPrintingId,
        copyId: null,
        fromCollectionId: collectionId,
        fromCollectionName: "Value History Binder",
        createdAt: dayOffset(2),
      })
      .execute();

    const group = await friendGroups.createWithOwner(
      {
        slug: `vh-${userId.slice(0, 8)}`,
        name: "Value History Group",
        description: null,
        code: null,
      },
      userId,
    );
    groupId = group.id;

    const groupCollection = await db
      .insertInto("collections")
      .values({
        userId: null,
        groupId: group.id,
        name: "Group Bulk Box",
        isInbox: false,
        sortOrder: 1,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    groupCollectionId = groupCollection.id;

    const groupCopy = await db
      .insertInto("copies")
      .values({ printingId: normalPrintingId, collectionId: groupCollection.id })
      .returning("id")
      .executeTakeFirstOrThrow();

    await db
      .insertInto("collectionEvents")
      .values({
        userId,
        action: "added" as const,
        printingId: normalPrintingId,
        copyId: groupCopy.id,
        toCollectionId: groupCollection.id,
        toCollectionName: "Group Bulk Box",
        createdAt: dayOffset(2),
      })
      .execute();

    await seedTestUser(db, { id: memberId });
    await db
      .insertInto("friendGroupMembers")
      .values({ groupId: group.id, userId: memberId, role: "member" })
      .execute();
    const sharedBox = await db
      .insertInto("collections")
      .values({
        userId: null,
        groupId: group.id,
        name: "Shared Trade Box",
        isInbox: false,
        sortOrder: 2,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    sharedBoxId = sharedBox.id;
    const [ownBoxCopy, memberBoxCopy] = await db
      .insertInto("copies")
      .values([
        { printingId: normalPrintingId, collectionId: sharedBoxId },
        { printingId: normalPrintingId, collectionId: sharedBoxId },
      ])
      .returning("id")
      .execute();
    await db
      .insertInto("collectionEvents")
      .values([
        {
          userId,
          action: "added" as const,
          printingId: normalPrintingId,
          copyId: ownBoxCopy!.id,
          toCollectionId: sharedBoxId,
          toCollectionName: "Shared Trade Box",
          createdAt: dayOffset(3),
        },
        {
          userId: memberId,
          action: "added" as const,
          printingId: normalPrintingId,
          copyId: memberBoxCopy!.id,
          toCollectionId: sharedBoxId,
          toCollectionName: "Shared Trade Box",
          createdAt: dayOffset(1),
        },
      ])
      .execute();

    await repo.refreshLatestPrices();
  });

  afterAll(async () => {
    await db.deleteFrom("collectionEvents").where("userId", "in", [userId, memberId]).execute();
    await db
      .deleteFrom("copies")
      .where("collectionId", "in", [collectionId, groupCollectionId, sharedBoxId])
      .execute();
    await db
      .deleteFrom("collections")
      .where("id", "in", [collectionId, groupCollectionId, sharedBoxId])
      .execute();
    await db.deleteFrom("friendGroups").where("id", "=", groupId).execute();
    await db.deleteFrom("users").where("id", "in", [userId, memberId]).execute();
    await sql`
      DELETE FROM marketplace_product_prices pp
      USING marketplace_products mp
      WHERE mp.id = pp.marketplace_product_id
        AND mp.external_id IN (91001, 91002)
    `.execute(db);
    await sql`
      DELETE FROM marketplace_product_variants mpv
      USING marketplace_products mp
      WHERE mp.id = mpv.marketplace_product_id
        AND mp.external_id IN (91001, 91002)
    `.execute(db);
    await db
      .deleteFrom("marketplaceProducts")
      .where("externalId", "in", [91_001, 91_002])
      .execute();
    await sql`
      DELETE FROM marketplace_groups
      WHERE (marketplace, group_id) IN ((${mpTcg}, ${tcgGroupId}), ('cardtrader', ${ctGroupId}))
    `.execute(db);
    await deletePrintingsById(db, [normalPrintingId, ctPrintingId]);
    await repo.refreshLatestPrices();
  });

  it("keeps a proxy out of current and historical value even after removal", async () => {
    const history = () =>
      repo.collectionValueTimeSeries({
        userId,
        marketplace: mpTcg,
        collectionIds: [collectionId],
        cutoff: null,
        scope: {},
      });
    const before = await history();
    const value = await repo.singleCollectionValue(collectionId, mpTcg);
    const copy = await db
      .insertInto("copies")
      .values({ printingId: normalPrintingId, collectionId, isProxy: true })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("collectionEvents")
      .values({
        userId,
        action: "added",
        printingId: normalPrintingId,
        copyId: copy.id,
        toCollectionId: collectionId,
        createdAt: dayOffset(2),
      })
      .execute();
    expect(await repo.singleCollectionValue(collectionId, mpTcg)).toEqual(value);
    const values = await repo.collectionValues([collectionId], mpTcg);
    expect(values.get(collectionId)).toEqual(value);
    expect(await history()).toEqual(before);
    await db.updateTable("copies").set({ isProxy: false }).where("id", "=", copy.id).execute();
    const realCopyValue = await repo.singleCollectionValue(collectionId, mpTcg);
    const realCopyHistory = await history();
    expect(realCopyValue?.totalValueCents).toBe(300);
    expect(realCopyHistory.at(-1)?.valueCents).toBe(300);
    await db.updateTable("copies").set({ isProxy: true }).where("id", "=", copy.id).execute();
    expect(await history()).toEqual(before);

    await db
      .insertInto("collectionEvents")
      .values({
        userId,
        action: "removed",
        printingId: normalPrintingId,
        copyId: copy.id,
        fromCollectionId: collectionId,
        createdAt: dayOffset(0),
      })
      .execute();
    await db.deleteFrom("copies").where("id", "=", copy.id).execute();
    expect(await history()).toEqual(before);
  });

  it("ends the series on the same value the Stats card shows", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [collectionId],
      cutoff: null,
      scope: {},
    });
    const values = await repo.collectionValues([collectionId], mpTcg);

    const last = series.at(-1);
    expect(last).toBeDefined();
    expect(last!.valueCents).toBe(values.get(collectionId)!.totalValueCents);
  });

  it("ends the series on the collection's actual copy count", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [collectionId],
      cutoff: null,
      scope: {},
    });

    expect(series.at(-1)!.copyCount).toBe(3);
  });

  it("leaves group-collection copies out of the all-collections total", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: null,
      cutoff: null,
      scope: {},
    });

    expect(series.at(-1)!.copyCount).toBe(3);
  });

  it("counts group copies when that collection is the one selected", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [groupCollectionId],
      cutoff: null,
      scope: {},
    });
    const value = await repo.singleCollectionValue(groupCollectionId, mpTcg);

    expect(series.at(-1)!.copyCount).toBe(1);
    expect(series.at(-1)!.valueCents).toBe(value!.totalValueCents);
  });

  it("walks back another member's recent addition to a selected group collection", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [sharedBoxId],
      cutoff: null,
      scope: {},
    });

    expect(series.map((point) => point.copyCount)).toEqual([1, 1, 2, 2]);
  });

  it("spans the whole requested range even with no events inside it", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [collectionId],
      cutoff: new Date(Date.now() - 86_400_000),
      scope: {},
    });

    expect(series.length).toBe(2);
    expect(series.at(-1)!.copyCount).toBe(3);
  });

  it("returns dates ascending with no gaps", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: mpTcg,
      collectionIds: [collectionId],
      cutoff: null,
      scope: {},
    });

    for (let i = 1; i < series.length; i++) {
      const previous = new Date(`${series[i - 1]!.date}T00:00:00Z`);
      previous.setUTCDate(previous.getUTCDate() + 1);
      expect(series[i]!.date).toBe(previous.toISOString().slice(0, 10));
    }
  });

  it("holds the invariant on cardtrader too, where the Zero rule applies", async () => {
    const series = await repo.collectionValueTimeSeries({
      userId,
      marketplace: "cardtrader",
      collectionIds: [collectionId],
      cutoff: null,
      scope: {},
    });
    const values = await repo.collectionValues([collectionId], "cardtrader");

    expect(series.at(-1)!.valueCents).toBe(values.get(collectionId)!.totalValueCents);
  });

  it("prices a printing from its cheapest bound SKU, not an arbitrary one", async () => {
    const row = await db
      .selectFrom("mvLatestPrintingPrices")
      .select("headlineCents")
      .where("printingId", "=", normalPrintingId)
      .where("marketplace", "=", mpTcg)
      .executeTakeFirstOrThrow();

    expect(row.headlineCents).toBe(100);
  });

  it("returns the same total on repeated calls", async () => {
    const runs = await Promise.all(
      [0, 1, 2].map(async () => {
        const series = await repo.collectionValueTimeSeries({
          userId,
          marketplace: mpTcg,
          collectionIds: [collectionId],
          cutoff: null,
          scope: {},
        });
        return series.at(-1)!.valueCents;
      }),
    );

    expect(new Set(runs).size).toBe(1);
  });

  it("carries a CardTrader Zero price forward past days without one", async () => {
    const row = await db
      .selectFrom("mvLatestPrintingPrices")
      .select("headlineCents")
      .where("printingId", "=", ctPrintingId)
      .where("marketplace", "=", "cardtrader")
      .executeTakeFirstOrThrow();

    expect(row.headlineCents).toBe(250);
  });

  it("keeps the latest view equal to the daily view's most recent day", async () => {
    const daily = await db
      .selectFrom("mvDailyPrintingPrices")
      .select(["headlineCents"])
      .where("printingId", "=", normalPrintingId)
      .where("marketplace", "=", mpTcg)
      .orderBy("day", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    const latest = await db
      .selectFrom("mvLatestPrintingPrices")
      .select("headlineCents")
      .where("printingId", "=", normalPrintingId)
      .where("marketplace", "=", mpTcg)
      .executeTakeFirstOrThrow();

    expect(latest.headlineCents).toBe(daily.headlineCents);
  });
});

const domainUserId = crypto.randomUUID();
const furyPrintingId = crypto.randomUUID();
const furyChaosPrintingId = crypto.randomUUID();
const domainCtx = createDbContext(domainUserId);

describe.skipIf(!domainCtx)("collection value history domain scope (integration)", () => {
  const { db } = domainCtx!;
  const repo = marketplaceRepo(db);
  const groupId = 80_103;
  const externalIds = [91_003, 91_004];
  let collectionId = "";

  beforeAll(async () => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const seedPrinting = await db
      .selectFrom("faces")
      .select(["setId", "artist"])
      .where("id", "=", PRINTING_1.id)
      .executeTakeFirstOrThrow();

    await insertPrintings(
      db,
      [
        { id: furyPrintingId, shortCode: "VH-011", cardId: CARDS["annie-fiery"].id },
        { id: furyChaosPrintingId, shortCode: "VH-012", cardId: CARDS["dark-child-starter"].id },
      ].map((p) => ({
        ...p,
        publicCode: `${p.shortCode}/012`,
        setId: seedPrinting.setId,
        artist: seedPrinting.artist,
        rarity: "common",
        artVariant: "normal",
        isSigned: false,
        finish: "normal",
        size: "standard",
        language: "EN",
      })),
    );

    await seedTestUser(db, { id: domainUserId });
    const collection = await db
      .insertInto("collections")
      .values({ userId: domainUserId, name: "Domain Binder", isInbox: false, sortOrder: 1 })
      .returning("id")
      .executeTakeFirstOrThrow();
    collectionId = collection.id;

    await db
      .insertInto("marketplaceGroups")
      .values({ marketplace: "tcgplayer", groupId, name: "VH Domains", abbreviation: null })
      .onConflict((oc) => oc.columns(["marketplace", "groupId"]).doNothing())
      .execute();
    const products = await db
      .insertInto("marketplaceProducts")
      .values(
        externalIds.map((externalId) => ({
          marketplace: "tcgplayer",
          groupId,
          externalId,
          productName: `VH Domains ${externalId}`,
          finish: "normal",
          language: null,
        })),
      )
      .returning(["id", "externalId"])
      .execute();
    const productId = (externalId: number) =>
      products.find((product) => product.externalId === externalId)!.id;
    await db
      .insertInto("marketplaceProductVariants")
      .values([
        { marketplaceProductId: productId(91_003), printingId: furyPrintingId },
        { marketplaceProductId: productId(91_004), printingId: furyChaosPrintingId },
      ])
      .execute();
    await db
      .insertInto("marketplaceProductPrices")
      .values([
        { marketplaceProductId: productId(91_003), recordedAt: today, marketCents: 100 },
        { marketplaceProductId: productId(91_004), recordedAt: today, marketCents: 1000 },
      ])
      .execute();

    const copies = await db
      .insertInto("copies")
      .values([
        { printingId: furyPrintingId, collectionId },
        { printingId: furyChaosPrintingId, collectionId },
      ])
      .returning(["id", "printingId"])
      .execute();
    await db
      .insertInto("collectionEvents")
      .values(
        copies.map((copy) => ({
          userId: domainUserId,
          action: "added" as const,
          printingId: copy.printingId,
          copyId: copy.id,
          toCollectionId: collectionId,
          toCollectionName: "Domain Binder",
          createdAt: new Date(Date.now() - 86_400_000),
        })),
      )
      .execute();

    await repo.refreshLatestPrices();
  });

  afterAll(async () => {
    await db.deleteFrom("collectionEvents").where("userId", "=", domainUserId).execute();
    await db.deleteFrom("copies").where("collectionId", "=", collectionId).execute();
    await db.deleteFrom("collections").where("id", "=", collectionId).execute();
    await db.deleteFrom("users").where("id", "=", domainUserId).execute();
    await sql`
      DELETE FROM marketplace_product_prices pp
      USING marketplace_products mp
      WHERE mp.id = pp.marketplace_product_id
        AND mp.external_id IN (91003, 91004)
    `.execute(db);
    await sql`
      DELETE FROM marketplace_product_variants mpv
      USING marketplace_products mp
      WHERE mp.id = mpv.marketplace_product_id
        AND mp.external_id IN (91003, 91004)
    `.execute(db);
    await db.deleteFrom("marketplaceProducts").where("externalId", "in", externalIds).execute();
    await sql`
      DELETE FROM marketplace_groups WHERE marketplace = 'tcgplayer' AND group_id = ${groupId}
    `.execute(db);
    await deletePrintingsById(db, [furyPrintingId, furyChaosPrintingId]);
    await repo.refreshLatestPrices();
  });

  async function latestValue(domains: string[]): Promise<number> {
    const series = await repo.collectionValueTimeSeries({
      userId: domainUserId,
      marketplace: "tcgplayer",
      collectionIds: [collectionId],
      cutoff: null,
      scope: { domains },
    });
    return series.at(-1)?.valueCents ?? 0;
  }

  it("keeps every card that has the one selected domain", async () => {
    expect(await latestValue(["fury"])).toBe(1100);
    expect(await latestValue(["chaos"])).toBe(1000);
  });

  it("keeps a card on two selected domains only when all its domains are selected", async () => {
    expect(await latestValue(["fury", "chaos"])).toBe(1100);
    expect(await latestValue(["fury", "order"])).toBe(100);
    expect(await latestValue(["calm", "order"])).toBe(0);
  });
});

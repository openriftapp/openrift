import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import { storesRepo } from "../../stores/repositories/stores.js";
import { friendGroupShopsRepo } from "./friend-group-shops.js";
import { friendGroupsRepo } from "./friend-groups.js";

const OWNER_ID = crypto.randomUUID();
const ORGANIZER_ID = `fgs-${crypto.randomUUID()}`;
const UVSGAMES_STORE_ID = 990_801;
const UVSGAMES_EVENT_ID = "fgs-uvs-1";
const TWIN_EVENT_ID = "fgs-uvs-2";
// The mirror has no provider column, so isolation is by key prefix.
const UPCOMING_ID = "990100000000000001";
const PAST_ID = "990100000000000002";
const FAR_ID = "990100000000000003";

const ctx = createDbContext(OWNER_ID);

describe.skipIf(!ctx)("friendGroupShopsRepo (integration)", () => {
  const { db } = ctx!;
  const repo = friendGroupShopsRepo(db);
  const groups = friendGroupsRepo(db);
  let groupId = "";
  let storeId = "";

  const day = 24 * 60 * 60 * 1000;
  const inDays = (days: number) => new Date(Date.now() + days * day);
  const upcomingAt = inDays(3);

  beforeAll(async () => {
    await seedTestUser(db, { id: OWNER_ID });
    const group = await groups.createWithOwner(
      {
        slug: `fgs-${Date.now().toString(36)}`,
        name: "Hexgate Playgroup",
        description: null,
        code: null,
      },
      OWNER_ID,
    );
    groupId = group.id;
    const address = "1 Yordle Lane, Bandle City";
    const store = await db
      .insertInto("stores")
      .values({ slug: `fgs-${crypto.randomUUID()}`, name: "FGS Bandle City Games", address })
      .returning("id")
      .executeTakeFirstOrThrow();
    storeId = store.id;
    await db
      .insertInto("uvsgamesStores")
      .values({ id: UVSGAMES_STORE_ID, name: "FGS BANDLE CITY GAMES LLC", storeId })
      .execute();
    await db
      .insertInto("uvsgamesEvents")
      .values(
        [
          { externalId: UVSGAMES_EVENT_ID, name: "FGS Summoner Skirmish", startAt: inDays(1) },
          { externalId: TWIN_EVENT_ID, name: "FGS Weekly Nexus Night", startAt: upcomingAt },
        ].map((event) => ({
          ...event,
          displayStatus: "upcoming",
          eventFormat: "Constructed",
          storeId: UVSGAMES_STORE_ID,
          contentHash: "hash",
          lastSeenAt: new Date(),
        })),
      )
      .execute();
    await db
      .insertInto("playriftboundOrganizers")
      .values({
        id: ORGANIZER_ID,
        storeId,
        name: "FGS Bandle City Games",
        city: "Bandle City",
        adminArea: null,
        address: "1 Yordle Lane, Bandle City",
        latitude: 52.37,
        longitude: 9.73,
      })
      .execute();
    const event = (tournamentId: string, startAt: Date) => ({
      tournamentId,
      organizerId: ORGANIZER_ID,
      name: `FGS Nexus Night ${tournamentId}`,
      startAt,
      tournamentType: "NEXUS_NIGHT",
      format: "CONSTRUCTED",
      playerFormat: "ONE_V_ONE",
      participantCapacity: 16,
      registeredCount: 4,
      waitlistedCount: 0,
      pricing: "FREE",
      entryFeeCurrency: null,
      entryFeeMinor: null,
      contentHash: "hash",
      lastSeenAt: new Date(),
    });
    await db
      .insertInto("playriftboundEvents")
      .values([
        event(UPCOMING_ID, upcomingAt),
        event(PAST_ID, inDays(-5)),
        event(FAR_ID, inDays(40)),
      ])
      .execute();
  });

  afterAll(async () => {
    await db
      .deleteFrom("playriftboundEvents")
      .where("tournamentId", "in", [UPCOMING_ID, PAST_ID, FAR_ID])
      .execute();
    await db.deleteFrom("playriftboundOrganizers").where("id", "=", ORGANIZER_ID).execute();
    await db
      .deleteFrom("uvsgamesEvents")
      .where("externalId", "in", [UVSGAMES_EVENT_ID, TWIN_EVENT_ID])
      .execute();
    await db.deleteFrom("uvsgamesStores").where("id", "=", UVSGAMES_STORE_ID).execute();
    if (groupId !== "") {
      await db.deleteFrom("friendGroups").where("id", "=", groupId).execute();
    }
    if (storeId !== "") {
      await db.deleteFrom("stores").where("id", "=", storeId).execute();
    }
    await db.deleteFrom("users").where("id", "=", OWNER_ID).execute();
  });

  it("finds a store once, with what is ahead of it on both platforms", async () => {
    const results = await repo.searchShops("Bandle City");
    expect(results.filter((shop) => shop.storeId === storeId)).toEqual([
      {
        storeId,
        name: "FGS Bandle City Games",
        location: "1 Yordle Lane, Bandle City",
        upcomingCount: 3,
      },
    ]);
  });

  it("finds a store by the name only one platform uses", async () => {
    const results = await repo.searchShops("bandle city games llc");
    expect(results.map((shop) => shop.storeId)).toEqual([storeId]);
  });

  it("links, lists, counts and unlinks the store, with an event listed twice shown once", async () => {
    expect(await repo.storeExists(storeId)).toBe(true);
    await repo.linkShop({ groupId, storeId });
    await repo.linkShop({ groupId, storeId });

    expect(await repo.countShops(groupId)).toBe(1);
    const [shop] = await repo.listShops(groupId);
    expect(shop).toMatchObject({ storeId, upcomingCount: 3 });
    expect(shop?.nextEventAt?.getTime()).toBeLessThan(inDays(2).getTime());

    const window = await repo.listEventsInWindow(groupId, 30, 14);
    expect(window.map((event) => [event.source, event.externalId])).toEqual([
      ["playriftbound", PAST_ID],
      ["uvsgames", UVSGAMES_EVENT_ID],
      ["playriftbound", UPCOMING_ID],
    ]);
    expect(window[0]).toMatchObject({ storeId, eventFormat: "CONSTRUCTED" });

    const feed = await repo.listFeedEvents(groupId, 30);
    expect(feed.map((event) => event.externalId)).toEqual([
      PAST_ID,
      UVSGAMES_EVENT_ID,
      UPCOMING_ID,
      FAR_ID,
    ]);
    const suggested = await repo.listEventsBetween(groupId, inDays(0), inDays(5));
    expect(suggested.map((event) => event.externalId)).toEqual([UVSGAMES_EVENT_ID, TWIN_EVENT_ID]);

    expect(await repo.unlinkShop(groupId, storeId)).toBe(true);
    expect(await repo.countShops(groupId)).toBe(0);
  });

  it("gives a group no street address or page of a hidden store, and lets no new group follow it", async () => {
    await repo.linkShop({ groupId, storeId });
    await db
      .updateTable("stores")
      .set({ isHidden: true, address: "1 Secret Street, Bandle City", city: "Bandle City" })
      .where("id", "=", storeId)
      .execute();
    try {
      expect(await repo.storeExists(storeId)).toBe(false);
      expect(await repo.listShops(groupId)).toMatchObject([
        { storeSlug: null, location: "Bandle City" },
      ]);
      const feed = await repo.listFeedEvents(groupId, 30);
      expect(new Set(feed.map((event) => event.location))).toEqual(new Set(["Bandle City"]));
    } finally {
      await db.updateTable("stores").set({ isHidden: false }).where("id", "=", storeId).execute();
      await repo.unlinkShop(groupId, storeId);
    }
  });

  it("keeps following a store that is merged into another, and only once", async () => {
    const target = await db
      .insertInto("stores")
      .values({ slug: `fgs-${crypto.randomUUID()}`, name: "FGS Bandle City Games" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await repo.linkShop({ groupId, storeId });
    await repo.linkShop({ groupId, storeId: target.id });

    await storesRepo(db).mergeStores(target.id, [storeId]);
    storeId = target.id;

    const shops = await repo.listShops(groupId);
    expect(shops.map((shop) => shop.storeId)).toEqual([target.id]);
    expect(shops[0]?.upcomingCount).toBe(3);
  });
});

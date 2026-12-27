import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createDbContext } from "../../../test/integration-context.js";
import { storePagesRepo } from "./store-pages.js";

const ctx = createDbContext(crypto.randomUUID());

const UVSGAMES_ID = 990_951;
const ORGANIZER_ID = `stp-${crypto.randomUUID()}`;
const TWIN_ID = "990950000000000001";
const NEXT_ID = "990950000000000002";
const UNLISTED_ID = "990950000000000003";
const DAY_MS = 86_400_000;

describe.skipIf(!ctx)("storePagesRepo (integration)", () => {
  const { db } = ctx!;
  const repo = storePagesRepo(db);
  const slug = `stp-${crypto.randomUUID()}`;
  const oldSlug = `stp-${crypto.randomUUID()}`;
  const soon = new Date(Date.now() + DAY_MS);
  let storeId = "";

  beforeAll(async () => {
    const store = await db
      .insertInto("stores")
      .values({ slug, name: "STP Hexgate" })
      .returning("id")
      .executeTakeFirstOrThrow();
    storeId = store.id;
    await db.insertInto("storeSlugRedirects").values({ slug: oldSlug, storeId }).execute();
    await db
      .insertInto("uvsgamesStores")
      .values({ id: UVSGAMES_ID, name: "STP Hexgate", storeId })
      .execute();
    const uvsgames = (externalId: string, name: string, startAt: Date, displayStatus: string) => ({
      externalId,
      name,
      startAt,
      displayStatus,
      storeId: UVSGAMES_ID,
      contentHash: "hash",
      lastSeenAt: new Date(),
    });
    await db
      .insertInto("uvsgamesEvents")
      .values([
        uvsgames("stp-twin", "STP Weekly Nexus Night", soon, "upcoming"),
        uvsgames("stp-canceled", "STP Draft", soon, "canceled"),
        uvsgames("stp-past", "STP Past Night", new Date(Date.now() - 5 * DAY_MS), "complete"),
      ])
      .execute();
    await db
      .insertInto("playriftboundOrganizers")
      .values({ id: ORGANIZER_ID, name: "STP Hexgate", storeId })
      .execute();
    const playriftbound = (tournamentId: string, name: string, startAt: Date) => ({
      tournamentId,
      name,
      startAt,
      organizerId: ORGANIZER_ID,
      contentHash: "hash",
      lastSeenAt: new Date(),
    });
    await db
      .insertInto("playriftboundEvents")
      .values([
        playriftbound(TWIN_ID, "STP Nexus Night", soon),
        playriftbound(NEXT_ID, "STP Skirmish", new Date(Date.now() + 80 * DAY_MS)),
        { ...playriftbound(UNLISTED_ID, "STP Invitational", soon), isListed: false },
      ])
      .execute();
  });

  afterAll(async () => {
    await db.deleteFrom("uvsgamesEvents").where("storeId", "=", UVSGAMES_ID).execute();
    await db.deleteFrom("uvsgamesStores").where("id", "=", UVSGAMES_ID).execute();
    await db.deleteFrom("playriftboundEvents").where("organizerId", "=", ORGANIZER_ID).execute();
    await db.deleteFrom("playriftboundOrganizers").where("id", "=", ORGANIZER_ID).execute();
    await db.deleteFrom("stores").where("id", "=", storeId).execute();
  });

  it("finds a store by its slug and by one from before a merge", async () => {
    expect(await repo.getBySlug(slug)).toMatchObject({ id: storeId });
    expect(await repo.getBySlug(oldSlug)).toMatchObject({ slug });
    expect(await repo.getBySlug("stp-nowhere")).toBeUndefined();
  });

  it("lists what is ahead however far, once per event and without canceled or unlisted ones", async () => {
    const ahead = await repo.listedEvents(storeId, 0);
    expect(ahead.map((event) => event.externalId)).toEqual([TWIN_ID, NEXT_ID]);
    const recent = await repo.listedEvents(storeId, 30);
    expect(recent.map((event) => event.externalId)).toEqual(["stp-past", TWIN_ID, NEXT_ID]);
  });

  it("pages finished archive events, newest first, and leaves upcoming ones out", async () => {
    const seeded = await db
      .insertInto("metaEvents")
      .values(
        [
          { name: "STP One", eventDate: "2026-01-01", status: "complete" as const },
          { name: "STP Two", eventDate: "2026-02-01", status: "complete" as const },
          { name: "STP Ahead", eventDate: "2026-01-15", status: "upcoming" as const },
        ].map((event) => ({
          ...event,
          slug: `stp-${crypto.randomUUID().slice(0, 12)}`,
          format: "constructed",
          location: "1 Secret Street, Hexgate",
        })),
      )
      .returning(["id", "name"])
      .execute();
    try {
      await db
        .insertInto("metaEventSources")
        .values(
          seeded.map((event) => ({
            metaEventId: event.id,
            provider: "uvsgames",
            externalId:
              { "STP One": "stp-past", "STP Two": "stp-twin" }[event.name] ?? "stp-canceled",
            label: "uvsgames",
          })),
        )
        .execute();
      const first = await repo.pastEvents(storeId, { limit: 1, offset: 0 });
      const second = await repo.pastEvents(storeId, { limit: 1, offset: 1 });
      expect(first.total).toBe(2);
      const listed = await repo.sitemapEntries();
      expect(listed.map((entry) => entry.slug)).toContain(slug);
      await repo.updateVisibility(slug, { isAddressHidden: true });
      const locations = await db
        .selectFrom("metaEvents")
        .select(["name", "location"])
        .where("name", "in", ["STP One", "STP Two"])
        .execute();
      expect(locations.map((event) => event.location)).toEqual([null, null]);
      expect([...first.rows, ...second.rows].map((event) => event.name)).toEqual([
        "STP Two",
        "STP One",
      ]);
    } finally {
      await db
        .deleteFrom("metaEvents")
        .where(
          "id",
          "in",
          seeded.map((event) => event.id),
        )
        .execute();
    }
  });

  it("finds the closest stores first, those with events ahead before the rest", async () => {
    const place = { latitude: -48.876, longitude: -123.393 };
    await db
      .updateTable("stores")
      .set({ ...place, isAddressHidden: false })
      .where("id", "=", storeId)
      .execute();
    const quiet = await db
      .insertInto("stores")
      .values([
        { slug: `stp-${crypto.randomUUID()}`, name: "STP Quiet", ...place },
        {
          slug: `stp-${crypto.randomUUID()}`,
          name: "STP Private",
          ...place,
          isAddressHidden: true,
        },
      ])
      .returning("id")
      .execute();
    try {
      const near = await repo.nearby(place.latitude + 0.1, place.longitude);
      expect(near.map((store) => store.name)).toEqual(["STP Hexgate", "STP Quiet"]);
      expect(near[0]).toMatchObject({ eventName: "STP Nexus Night" });
      expect(near[0]?.distanceKm).toBeCloseTo(11.1, 0);
      expect(await repo.nearby(place.latitude + 5, place.longitude)).toEqual([]);
      const found = await repo.search("STP Hexgate");
      expect(found[0]).toMatchObject({ slug, eventName: "STP Nexus Night", distanceKm: null });
    } finally {
      await db
        .deleteFrom("stores")
        .where(
          "id",
          "in",
          quiet.map((store) => store.id),
        )
        .execute();
    }
  });

  it("hides a page or an address, and says when there is no such store", async () => {
    expect(await repo.updateVisibility(slug, { isAddressHidden: true })).toBe(true);
    expect(await repo.getBySlug(slug)).toMatchObject({ isHidden: false, isAddressHidden: true });
    expect(await repo.updateVisibility("stp-nowhere", { isHidden: true })).toBe(false);
    await repo.updateVisibility(slug, { isHidden: true });
    const listed = await repo.sitemapEntries();
    expect(listed.map((entry) => entry.slug)).not.toContain(slug);
  });
});

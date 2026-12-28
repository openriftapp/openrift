import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos, createTransact } from "../../../deps.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import { distinctionKey } from "../repositories/stores.js";
import { matchStores } from "./match-stores.js";
import {
  createStore,
  markStoresDifferent,
  mergeTwoStores,
  splitStore,
  updateStoreFacts,
} from "./store-admin.js";

const ADMIN = crypto.randomUUID();
const ctx = createDbContext(ADMIN);

const OLD_ID = 990_961;
const ORGANIZER_ID = `sad-${crypto.randomUUID()}`;
const PLACE = { latitude: -51.111, longitude: -161.222 };

describe.skipIf(!ctx)("store admin tools (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const transact = createTransact(db);

  const slugOfOrganizer = async () => {
    const row = await db
      .selectFrom("playriftboundOrganizers as o")
      .innerJoin("stores as s", "s.id", "o.storeId")
      .select("s.slug")
      .where("o.id", "=", ORGANIZER_ID)
      .executeTakeFirstOrThrow();
    return row.slug;
  };
  const slugOfOld = async () => {
    const row = await db
      .selectFrom("uvsgamesStores as u")
      .innerJoin("stores as s", "s.id", "u.storeId")
      .select("s.slug")
      .where("u.id", "=", OLD_ID)
      .executeTakeFirstOrThrow();
    return row.slug;
  };

  beforeAll(async () => {
    await seedTestUser(db, { id: ADMIN, isAdmin: true });
    await db
      .insertInto("uvsgamesStores")
      .values({ id: OLD_ID, name: "SAD Hexgate Hobbies", address: "1 Row, Zaun", ...PLACE })
      .execute();
    await db
      .insertInto("playriftboundOrganizers")
      .values({ id: ORGANIZER_ID, name: "SAD Hexgate Hobbies", address: "1 Row, Zaun", ...PLACE })
      .execute();
    await matchStores(transact);
  });

  afterAll(async () => {
    await db.deleteFrom("uvsgamesStores").where("id", "=", OLD_ID).execute();
    await db.deleteFrom("playriftboundOrganizers").where("id", "=", ORGANIZER_ID).execute();
    await db.deleteFrom("stores").where("name", "like", "SAD %").execute();
    await db.deleteFrom("admins").where("userId", "=", ADMIN).execute();
    await db.deleteFrom("users").where("id", "=", ADMIN).execute();
  });

  it("splits a wrong match for good, and suggests neither store again", async () => {
    const slug = await slugOfOld();
    expect(await slugOfOrganizer()).toBe(slug);

    const { newSlug } = await splitStore(
      transact,
      slug,
      { source: "playriftbound", sourceId: ORGANIZER_ID },
      ADMIN,
    );
    expect(await slugOfOrganizer()).toBe(newSlug);
    await matchStores(transact);
    expect(await slugOfOrganizer()).toBe(newSlug);
    expect(await slugOfOld()).toBe(slug);

    const ids = new Set<string>();
    for (const own of [slug, newSlug]) {
      const store = await repos.storePages.getBySlug(own);
      ids.add(store!.id);
    }
    const pairs = await repos.storeAdmin.duplicatePairs();
    expect(pairs.filter((pair) => ids.has(pair.storeId))).toEqual([]);

    await expect(
      splitStore(transact, slug, { source: "uvsgames", sourceId: String(OLD_ID) }, ADMIN),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("merges two stores by hand, against an earlier decision too", async () => {
    const [from, into] = [await slugOfOrganizer(), await slugOfOld()];
    expect(await mergeTwoStores(transact, from, into)).toMatchObject({
      kept: into,
      gone: from,
    });
    const kept = await repos.storePages.getBySlug(from);
    expect(kept).toMatchObject({ slug: into });
    expect(await repos.stores.sourceRecords(kept!.id)).toHaveLength(2);
    await expect(mergeTwoStores(transact, into, into)).rejects.toMatchObject({ status: 400 });
  });

  it("keeps the hidden flags on both sides of a split, and through a merge", async () => {
    const slug = await slugOfOld();
    await repos.storePages.updateVisibility(slug, { isAddressHidden: true });
    const { newSlug } = await splitStore(
      transact,
      slug,
      { source: "playriftbound", sourceId: ORGANIZER_ID },
      ADMIN,
    );
    expect(await repos.storePages.getBySlug(newSlug)).toMatchObject({ isAddressHidden: true });
    await repos.storePages.updateVisibility(slug, { isAddressHidden: false });
    await mergeTwoStores(transact, newSlug, slug);
    expect(await repos.storePages.getBySlug(slug)).toMatchObject({ isAddressHidden: true });
    await repos.storePages.updateVisibility(slug, { isAddressHidden: false });
  });

  it("carries a decision along when one of the two stores is merged", async () => {
    const facts = { address: null, city: null, country: null, website: null };
    const place = { latitude: null, longitude: null };
    const ids: string[] = [];
    const slugs: string[] = [];
    for (const name of ["SAD Ember", "SAD Frost", "SAD Gale"]) {
      const slug = await createStore(transact, { name, ...facts, ...place });
      const store = await repos.storePages.getBySlug(slug);
      slugs.push(slug);
      ids.push(store!.id);
    }
    await markStoresDifferent(transact, slugs[0]!, slugs[1]!, ADMIN);
    await mergeTwoStores(transact, slugs[1]!, slugs[2]!);
    expect(await repos.stores.distinctions()).toContain(distinctionKey(ids[0]!, ids[2]!));
  });

  it("leaves the store with an owner, whichever way round it is merged", async () => {
    const facts = { address: null, city: null, country: null, website: null };
    const place = { latitude: null, longitude: null };
    const owned = await createStore(transact, { name: "SAD Owned", ...facts, ...place });
    const other = await createStore(transact, { name: "SAD Other", ...facts, ...place });
    const org = await repos.organizations.create({
      slug: `sad-${crypto.randomUUID()}`,
      name: "SAD Org",
      ownerUserId: ADMIN,
    });
    try {
      const store = await repos.storePages.getBySlug(owned);
      await repos.storeProfiles.setOwner(store!.id, org.id);
      expect(await mergeTwoStores(transact, owned, other)).toMatchObject({
        kept: owned,
        gone: other,
      });
      await expect(
        updateStoreFacts(transact, other, { name: "SAD Wrong", ...facts, ...place }),
      ).rejects.toMatchObject({ status: 409 });
    } finally {
      await repos.organizations.deleteById(org.id);
    }
  });

  it("suggests an added store beside a listed one until an admin says they differ", async () => {
    const facts = { address: "1 Row", city: "Zaun", country: null, website: null, ...PLACE };
    const added = await createStore(transact, { name: "SAD Hexgate Hobby", ...facts });
    const store = await repos.storePages.getBySlug(added);
    const suggested = async () => {
      const pairs = await repos.storeAdmin.duplicatePairs();
      return pairs.some((pair) => pair.storeId === store!.id || pair.otherId === store!.id);
    };
    expect(await suggested()).toBe(true);
    await markStoresDifferent(transact, added, await slugOfOld(), ADMIN);
    expect(await suggested()).toBe(false);
  });

  it("changes the facts of an added store only", async () => {
    const facts = { address: null, city: null, country: "DE", website: null, latitude: null };
    const added = await createStore(transact, { name: "SAD Lantern", ...facts, longitude: null });
    await updateStoreFacts(transact, added, { name: "SAD Beacon", ...facts, longitude: null });
    expect(await repos.storePages.getBySlug(added)).toMatchObject({ name: "SAD Beacon" });
    await expect(
      updateStoreFacts(transact, await slugOfOld(), {
        name: "SAD Beacon",
        ...facts,
        longitude: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
});

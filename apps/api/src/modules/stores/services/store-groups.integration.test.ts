import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos } from "../../../deps.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";

const PLAYER = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const REGULAR = crypto.randomUUID();
const HIRED = crypto.randomUUID();
const ctx = createDbContext(PLAYER);

describe.skipIf(!ctx)("groups run by a store (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const suffix = PLAYER.slice(0, 8);
  let storeId = "";
  let orgId = "";
  let groupId = "";

  const roles = async () => {
    const members = await repos.friendGroups.listMembers(groupId);
    const names = { [PLAYER]: "player", [OWNER]: "owner", [REGULAR]: "regular", [HIRED]: "hired" };
    return Object.fromEntries(
      members.map((m) => [names[m.userId], m.isStoreStaff ? `store ${m.role}` : m.role]),
    );
  };
  const handOver = async () => {
    await repos.storeGroups.offer(groupId, storeId, PLAYER);
    return await repos.storeGroups.acceptOffer(groupId, storeId);
  };

  beforeAll(async () => {
    for (const id of [PLAYER, OWNER, REGULAR, HIRED]) {
      await seedTestUser(db, { id });
    }
    const org = await repos.organizations.create({
      slug: `srg-${PLAYER}`,
      name: "SRG Hexgate",
      ownerUserId: OWNER,
    });
    orgId = org.id;
    await db
      .insertInto("organizationMembers")
      .values({ orgId, userId: PLAYER, role: "manager" })
      .execute();
    const store = await db
      .insertInto("stores")
      .values({ slug: `srg-${PLAYER}`, name: "SRG Hexgate", orgId })
      .returning("id")
      .executeTakeFirstOrThrow();
    storeId = store.id;
    const group = await repos.friendGroups.createWithOwner(
      { slug: `srg-${suffix}`, name: "SRG Regulars", description: null, code: null },
      PLAYER,
    );
    groupId = group.id;
    await repos.friendGroups.addMember(groupId, REGULAR, "admin");
  });

  afterAll(async () => {
    await db.deleteFrom("friendGroups").where("id", "=", groupId).execute();
    await db.deleteFrom("stores").where("id", "=", storeId).execute();
    await repos.organizations.deleteById(orgId);
    await db.deleteFrom("users").where("id", "in", [PLAYER, OWNER, REGULAR, HIRED]).execute();
  });

  it("changes nothing until the store accepts, and drops an offer whose maker gave the group away", async () => {
    await repos.storeGroups.offer(groupId, storeId, REGULAR);
    expect(await repos.storeGroups.listOffers(storeId)).toEqual([]);
    expect(await repos.storeGroups.acceptOffer(groupId, storeId)).toBeUndefined();
    expect(await roles()).toEqual({ player: "owner", regular: "admin" });
  });

  it("gives the store's people their roles and keeps everyone else", async () => {
    const group = await handOver();
    expect(group?.storeId).toBe(storeId);
    expect(await roles()).toEqual({
      owner: "store owner",
      player: "store admin",
      regular: "admin",
    });
    const shops = await repos.friendGroupShops.listShops(groupId);
    expect(shops.map((shop) => shop.storeId)).toEqual([storeId]);
  });

  it("follows the store's People list", async () => {
    const people = db.insertInto("organizationMembers");
    await people.values({ orgId, userId: HIRED, role: "manager" }).execute();
    expect(await roles()).toMatchObject({ hired: "store admin" });
    await db
      .deleteFrom("organizationMembers")
      .where("orgId", "=", orgId)
      .where("userId", "=", HIRED)
      .execute();
    expect(await roles()).toMatchObject({ hired: "member" });
  });

  it("lets a former group owner fall back to admin, not to member", async () => {
    const setRole = async (role: "judge" | "manager") => {
      await db
        .updateTable("organizationMembers")
        .set({ role })
        .where("orgId", "=", orgId)
        .where("userId", "=", PLAYER)
        .execute();
    };
    await setRole("judge");
    expect(await roles()).toMatchObject({ player: "admin" });
    await setRole("manager");
    expect(await roles()).toMatchObject({ player: "store admin" });
  });

  it("goes to the chosen player when the store hands it back", async () => {
    await repos.friendGroups.update(groupId, { isOpen: true });
    expect(await repos.friendGroups.handBackToMember(groupId, REGULAR)).toBe(true);
    expect(await roles()).toEqual({
      regular: "owner",
      owner: "admin",
      player: "admin",
      hired: "member",
    });
    expect(await repos.friendGroups.getById(groupId)).toMatchObject({
      storeId: null,
      isOpen: false,
    });
  });

  it("goes to its longest-standing admin when the store's organization is deleted", async () => {
    await repos.storeGroups.offer(groupId, storeId, REGULAR);
    await repos.friendGroups.transferOwnership(groupId, REGULAR, PLAYER);
    expect(await repos.storeGroups.deleteOffer(groupId)).toBe(false);
    await handOver();
    await repos.organizations.deleteById(orgId);
    expect(await roles()).toMatchObject({ player: "owner", owner: "admin", regular: "admin" });
  });

  it("starts a new group with the store's people", async () => {
    const org = await repos.organizations.create({
      slug: `srg-new-${PLAYER}`,
      name: "SRG Hexgate",
      ownerUserId: OWNER,
    });
    orgId = org.id;
    await db.updateTable("stores").set({ orgId }).where("id", "=", storeId).execute();
    const created = await repos.storeGroups.create(storeId, {
      slug: `srg-new-${suffix}`,
      name: "SRG Hexgate",
      description: null,
      code: null,
      isOpen: true,
    });
    const listed = await repos.storeGroups.listForStore(storeId);
    expect(listed).toMatchObject([{ id: created.id, isOpen: true, memberCount: 1 }]);
    await repos.friendGroups.deleteById(created.id);
  });
});

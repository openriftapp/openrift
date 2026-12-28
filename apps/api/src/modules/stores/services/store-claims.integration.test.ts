import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos, createTransact } from "../../../deps.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import { approveStoreClaim, rejectStoreClaim, submitStoreClaim } from "./store-claims.js";

const CLAIMANT = crypto.randomUUID();
const RIVAL = crypto.randomUUID();
const ADMIN = crypto.randomUUID();
const ctx = createDbContext(CLAIMANT);

describe.skipIf(!ctx)("store claims (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const transact = createTransact(db);
  const slug = `scl-${crypto.randomUUID()}`;
  let storeId = "";

  const pendingIdOf = async (userId: string) => {
    const claims = await repos.storeClaims.listPending();
    return claims.find((claim) => claim.userId === userId)!.id;
  };

  beforeAll(async () => {
    for (const id of [CLAIMANT, RIVAL, ADMIN]) {
      await seedTestUser(db, { id });
    }
    const store = await db
      .insertInto("stores")
      .values({ slug, name: "SCL Hexgate", website: "https://scl.example/" })
      .returning("id")
      .executeTakeFirstOrThrow();
    storeId = store.id;
  });

  afterAll(async () => {
    const owned = await repos.organizations.listForUser(CLAIMANT);
    await db.deleteFrom("stores").where("name", "like", "SCL %").execute();
    for (const org of owned) {
      await repos.organizations.deleteById(org.id);
    }
    await db.deleteFrom("users").where("id", "in", [CLAIMANT, RIVAL, ADMIN]).execute();
  });

  it("gives an approved store to a new organization, and to nobody else after", async () => {
    await submitStoreClaim(transact, { userId: CLAIMANT, message: "Mine", target: { storeId } });
    await submitStoreClaim(transact, { userId: RIVAL, message: "Mine", target: { storeId } });

    const approved = await approveStoreClaim(transact, await pendingIdOf(CLAIMANT), ADMIN);
    expect(approved).toEqual({
      userId: CLAIMANT,
      storeName: "SCL Hexgate",
      storeSlug: slug,
      leftoverLogoUrl: null,
    });
    expect(await repos.storeProfiles.listManaged(CLAIMANT)).toMatchObject([{ slug }]);

    const rivalClaim = await pendingIdOf(RIVAL);
    await expect(approveStoreClaim(transact, rivalClaim, ADMIN)).rejects.toMatchObject({
      status: 409,
    });
    expect(await repos.organizations.listForUser(RIVAL)).toEqual([]);
    await rejectStoreClaim(transact, rivalClaim, "Not confirmed", ADMIN);
    expect(await repos.storeClaims.listForUser(RIVAL)).toMatchObject([
      { status: "rejected", rejectNote: "Not confirmed", storeSlug: slug },
    ]);
  });

  it("creates a store that no platform lists, under the same organization", async () => {
    await submitStoreClaim(transact, {
      userId: CLAIMANT,
      message: "Our second branch",
      target: { name: "SCL Lantern", address: "1 Lantern Row", country: "DE", website: null },
    });
    const approved = await approveStoreClaim(transact, await pendingIdOf(CLAIMANT), ADMIN);
    expect(approved.storeSlug).toMatch(/^scl-lantern/u);
    const added = await repos.storePages.getBySlug(approved.storeSlug!);
    expect(await repos.storePages.isOnPlatform(added!.id)).toBe(false);
    expect(await repos.storeProfiles.listManaged(CLAIMANT)).toHaveLength(2);
    expect(await repos.organizations.listForUser(CLAIMANT)).toHaveLength(1);
  });

  it("takes the store's answer once per link, and none after a decision", async () => {
    await submitStoreClaim(transact, {
      userId: RIVAL,
      message: "New shop",
      target: { name: "SCL Third", address: "3 Row", country: "DE", website: null },
    });
    const id = await pendingIdOf(RIVAL);
    const token = crypto.randomUUID();
    await repos.storeClaims.setConfirmation(id, token, "shop@scl.example");
    expect(await repos.storeClaims.recordAnswer(token, "confirmed")).toBe(true);
    expect(await repos.storeClaims.recordAnswer(token, "denied")).toBe(false);
    expect(await repos.storeClaims.confirmationByToken(token)).toMatchObject({
      storeName: "SCL Third",
      storeAnswer: "confirmed",
    });
    await rejectStoreClaim(transact, id, null, ADMIN);
    expect(await repos.storeClaims.recordAnswer(token, "denied")).toBe(false);
  });

  it("keeps a profile, its hours and its links as entered", async () => {
    const openingHours = Array.from({ length: 7 }, (_, day) =>
      day === 6 ? [] : [{ from: "10:00", to: "19:00" }],
    );
    const values = {
      description: "Cards",
      website: null,
      openingHours,
      hoursNote: null,
      links: ["https://discord.gg/scl"],
    };
    await repos.storeProfiles.save(storeId, values);
    await repos.storeProfiles.save(storeId, { ...values, description: "More cards" });
    expect(await repos.storeProfiles.get(storeId)).toMatchObject({
      ...values,
      description: "More cards",
    });
  });

  it("moves an open claim along when its store is merged", async () => {
    const twin = await db
      .insertInto("stores")
      .values({ slug: `scl-${crypto.randomUUID()}`, name: "SCL Twin" })
      .returning("id")
      .executeTakeFirstOrThrow();
    await submitStoreClaim(transact, {
      userId: RIVAL,
      message: "Mine",
      target: { storeId: twin.id },
    });
    await repos.stores.mergeStores(storeId, [twin.id]);
    const claims = await repos.storeClaims.listPending();
    expect(claims.find((claim) => claim.userId === RIVAL)).toMatchObject({ storeId, slug });
    await expect(
      submitStoreClaim(transact, { userId: ADMIN, message: "x", target: { storeId: twin.id } }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("leaves nothing of the last owner behind for the next", async () => {
    await repos.storeProfiles.save(storeId, {
      description: "Old owner",
      website: null,
      openingHours: null,
      hoursNote: null,
      links: [],
    });
    expect(await repos.storeProfiles.clearOwner(slug)).toEqual({ logoUrl: null });
    expect(await repos.storeProfiles.get(storeId)).toBeUndefined();
    expect(await repos.storeProfiles.clearOwner(slug)).toBeUndefined();
  });
});

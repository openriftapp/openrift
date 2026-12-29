import { STORE_CARD_STOCK_MAX } from "@openrift/shared/contracts/store-cards";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos, createTransact } from "../../../deps.js";
import { PRINTING_1 } from "../../../test/fixtures/constants.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import { loadStoreCardLists } from "./store-card-lists.js";
import { sellCards, stopSelling, storeAccount } from "./store-cards.js";

const ownerId = crypto.randomUUID();
const ctx = createDbContext(ownerId);

describe.skipIf(!ctx)("store cards (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const transact = createTransact(db);
  const store = { id: "", name: "SCA Hexgate", country: "US" };
  let account: StoreAccount;
  const printingId = PRINTING_1.id;
  let slug = "";
  let orgId = "";
  let cardId = "";

  const item = (quantity: number, priceCents: number | null) => ({
    printingId,
    quantity,
    condition: null,
    priceCents,
  });
  const selling = async () => {
    const rows = await repos.storeAccounts.selling(account);
    return rows.map((row) => [row.copyIds.length, row.priceCents]);
  };

  beforeAll(async () => {
    await seedTestUser(db, { id: ownerId });
    const org = await repos.organizations.create({
      slug: `sca-${ownerId}`,
      name: store.name,
      ownerUserId: ownerId,
    });
    orgId = org.id;
    const row = await db
      .insertInto("stores")
      .values({ slug: `sca-${crypto.randomUUID()}`, name: store.name })
      .returning(["id", "slug"])
      .executeTakeFirstOrThrow();
    store.id = row.id;
    ({ slug } = row);
    await repos.storeProfiles.setOwner(store.id, orgId);
    const face = await db
      .selectFrom("printings as p")
      .innerJoin("faces as f", "f.id", "p.face1Id")
      .select("f.cardId")
      .where("p.id", "=", printingId)
      .executeTakeFirstOrThrow();
    ({ cardId } = face);
  });

  afterAll(async () => {
    await db.deleteFrom("stores").where("id", "=", store.id).execute();
    await repos.organizations.deleteById(orgId);
    await db.deleteFrom("users").where("id", "=", ownerId).execute();
  });

  it("creates one account for two people who open the page together", async () => {
    const [first, second] = await Promise.all([
      storeAccount(repos, transact, store),
      storeAccount(repos, transact, store),
    ]);
    account = first;
    expect(second.userId).toBe(first.userId);
    expect(await repos.storeAccounts.currencyOf(account)).toBe("USD");
  });

  it("keeps the account out of the lookups for people", async () => {
    const user = await repos.users.getById(account.userId);
    expect(await repos.users.getIdByEmail(user!.email)).toBeUndefined();
    const people = await repos.users.listWithCounts();
    expect(people.some((person) => person.id === account.userId)).toBe(false);
  });

  it("groups the copies for sale by price and removes them with their stock", async () => {
    await sellCards(transact, account, item(3, 250));
    await sellCards(transact, account, item(1, 300));
    expect(await selling()).toEqual([
      [3, 250],
      [1, 300],
    ]);

    const [cheap] = await repos.storeAccounts.selling(account);
    await stopSelling(repos, transact, account, cheap!.copyIds.slice(1));
    expect(await selling()).toEqual([
      [1, 250],
      [1, 300],
    ]);
    const stock = await repos.copies.listForCollection(account.stockCollectionId);
    expect(stock).toHaveLength(2);
  });

  it("refuses more copies of a printing than one request can remove", async () => {
    await expect(
      sellCards(transact, account, item(STORE_CARD_STOCK_MAX, null)),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("removes no copy that is not on the sell list", async () => {
    const inboxId = await repos.collections.ensureInbox(account.userId);
    const [other] = await repos.copies.insertBatch([
      { ...emptyCopy, printingId, collectionId: inboxId },
    ]);
    await expect(stopSelling(repos, transact, account, [other!.id])).rejects.toMatchObject({
      status: 404,
    });
  });

  it("adds to a wanted card, and keeps any version apart from one version", async () => {
    await repos.storeAccounts.addWanted(account, { cardId }, 4, 500);
    await repos.storeAccounts.addWanted(account, { cardId }, 2, null);
    await repos.storeAccounts.addWanted(account, { printingId }, 1, 100);
    const rows = await repos.storeAccounts.buying(account);
    expect(rows).toMatchObject([
      { cardId, printingId: null, quantity: 6, priceCents: 500 },
      { cardId, printingId, quantity: 1, priceCents: 100 },
    ]);
  });

  it("updates the quantity of a wanted card without touching its price", async () => {
    const [wanted] = await repos.storeAccounts.buying(account);
    await repos.storeAccounts.updateWanted(account, wanted!.id, { quantity: 3 });
    const [updated] = await repos.storeAccounts.buying(account);
    expect(updated).toMatchObject({ quantity: 3, priceCents: 500 });
  });

  it("shows each list to the people the store chose, with their own matches", async () => {
    const lists = (viewerId: string | null) => loadStoreCardLists(repos, store, viewerId);
    expect(await lists(ownerId)).toMatchObject({ selling: null, buying: null });

    const group = await repos.storeGroups.create(store.id, {
      slug: `sca-${ownerId.slice(0, 8)}`,
      name: store.name,
      description: null,
      code: null,
      isOpen: false,
    });
    const wishlist = await repos.lists.create({
      userId: ownerId,
      name: "Wants",
      intent: "wish",
      kind: "card",
      currency: "EUR",
      defaultTradeType: null,
    });
    const before = await lists(ownerId);
    expect(before.selling?.map((row) => [row.quantity, row.isMatch])).toEqual([
      [1, false],
      [1, false],
    ]);
    await repos.lists.createEntry({
      listId: wishlist.id,
      userId: ownerId,
      kind: "card",
      cardId,
      printingId: null,
      copyId: null,
      quantity: 1,
      pricePref: null,
      priceAbsoluteCents: null,
      tradeType: null,
    });
    const after = await lists(ownerId);
    expect(after.selling?.every((row) => row.isMatch)).toBe(true);
    expect(after.buying?.some((row) => row.isMatch)).toBe(false);

    expect(await lists(null)).toMatchObject({ selling: null, buying: null });
    const outsider = crypto.randomUUID();
    await seedTestUser(db, { id: outsider });
    await repos.friendGroups.addMember(group.id, outsider, "member");
    const joined = await lists(outsider);
    expect(joined.selling).toHaveLength(2);
    await repos.friendGroups.removeMember(group.id, outsider);
    expect(await lists(outsider)).toMatchObject({ selling: null, buying: null });
    await db.deleteFrom("users").where("id", "=", outsider).execute();
    await repos.storeAccounts.setVisibility(store.id, "selling", "public");
    const anonymous = await lists(null);
    expect(anonymous.selling).toHaveLength(2);
    expect(anonymous.selling?.some((row) => row.isMatch)).toBe(false);
    expect(anonymous.buying).toBeNull();
    await repos.storeAccounts.setVisibility(store.id, "selling", "private");
    expect(await lists(ownerId)).toMatchObject({ selling: null });
    await repos.friendGroups.deleteById(group.id);
  });

  it("deletes the account and its cards when the store loses its owner", async () => {
    await repos.storeProfiles.clearOwner(slug);
    expect(await repos.storeAccounts.get(store.id)).toBeUndefined();
    expect(await repos.users.existsById(account.userId)).toBe(false);
  });

  it("deletes the account when the organization is deleted", async () => {
    await repos.storeProfiles.setOwner(store.id, orgId);
    const second = await storeAccount(repos, transact, store);
    await sellCards(transact, second, item(1, null));
    await repos.organizations.deleteById(orgId);
    expect(await repos.users.existsById(second.userId)).toBe(false);
  });
});

const emptyCopy = {
  condition: null,
  grader: null,
  grade: null,
  notesPublic: null,
  notesPrivate: null,
  isAltered: false,
  isProxy: false,
};

import { STORE_CARD_STOCK_MAX } from "@openrift/shared/contracts/store-cards";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos, createTransact } from "../../../deps.js";
import { PRINTING_1 } from "../../../test/fixtures/constants.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import { loadStoreCardLists } from "./store-card-lists.js";
import {
  assertRoomToBuy,
  buyCard,
  importBuying,
  importSelling,
  sellCard,
  stopSelling,
  storeAccount,
} from "./store-cards.js";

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
    await sellCard(transact, account, item(3, 250));
    await sellCard(transact, account, item(1, 300));
    expect(await selling()).toEqual([
      [3, 250],
      [1, 300],
    ]);

    const [cheap] = await repos.storeAccounts.selling(account);
    await stopSelling(transact, account, cheap!.copyIds.slice(1));
    expect(await selling()).toEqual([
      [1, 250],
      [1, 300],
    ]);
    const stock = await repos.copies.listForCollection(account.stockCollectionId);
    expect(stock).toHaveLength(2);
  });

  it("refuses more copies of a printing than one request can remove", async () => {
    await expect(
      sellCard(transact, account, item(STORE_CARD_STOCK_MAX, null)),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("removes no copy that is not on the sell list", async () => {
    const inboxId = await repos.collections.ensureInbox(account.userId);
    const [other] = await repos.copies.insertBatch([
      { ...emptyCopy, printingId, collectionId: inboxId },
    ]);
    await expect(stopSelling(transact, account, [other!.id])).rejects.toMatchObject({
      status: 404,
    });
  });

  const want = (
    target: { cardId: string } | { printingId: string },
    quantity: number,
    priceCents: number | null,
  ) => repos.storeAccounts.putWanted(account, [{ target, quantity, priceCents }], "add");

  it("adds to a wanted card, and keeps any version apart from one version", async () => {
    await want({ cardId }, 4, 500);
    await want({ cardId }, 2, null);
    await want({ printingId }, 1, 100);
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

  it("replaces a list with an upload, and touches only what differs", async () => {
    const before = await repos.storeAccounts.selling(account);
    const kept = before[0]!.copyIds[0];
    const result = await importSelling(transact, account, "replace", [item(2, 999)]);
    expect(result).toEqual({ added: 0, changed: 2, removed: 0, held: 0 });
    expect(await selling()).toEqual([[2, 999]]);
    const after = await repos.storeAccounts.selling(account);
    expect(after[0]!.copyIds).toContain(kept);

    expect(await importSelling(transact, account, "add", [item(1, 999), item(1, 300)])).toEqual({
      added: 2,
      changed: 0,
      removed: 0,
      held: 0,
    });
    expect(await selling()).toEqual([
      [3, 999],
      [1, 300],
    ]);
    const again = [item(1, 250), item(1, 300)];
    await importSelling(transact, account, "replace", again);
    expect(await importSelling(transact, account, "replace", again)).toEqual({
      added: 0,
      changed: 0,
      removed: 0,
      held: 0,
    });
  });

  it("refuses an upload whose preview no longer holds", async () => {
    const expected = { added: 9, changed: 0, removed: 0 };
    const before = await selling();
    await expect(
      importSelling(transact, account, "replace", [item(1, 5)], expected),
    ).rejects.toMatchObject({ status: 409 });
    expect(await selling()).toEqual(before);
  });

  it("replaces the cards it buys, prices included", async () => {
    const version = { kind: "printing" as const, printingId };
    const any = { kind: "card" as const, cardId };
    const result = await importBuying(transact, account, "replace", [
      { target: any, quantity: 5, priceCents: null },
    ]);
    expect(result).toEqual({ added: 0, changed: 1, removed: 1 });
    expect(await repos.storeAccounts.buying(account)).toMatchObject([
      { cardId, printingId: null, quantity: 5, priceCents: null },
    ]);
    await importBuying(transact, account, "add", [{ target: version, quantity: 1, priceCents: 1 }]);
    expect(await repos.storeAccounts.buying(account)).toHaveLength(2);
  });

  it("adds a batch once, however often it is sent", async () => {
    await importSelling(transact, account, "replace", [item(1, 100)]);
    const batchId = crypto.randomUUID();
    const send = () => importSelling(transact, account, "add", [item(2, 100)], undefined, batchId);
    expect(await send()).toEqual({ added: 2, changed: 0, removed: 0, held: 0 });
    expect(await send()).toEqual({ added: 2, changed: 0, removed: 0, held: 0 });
    expect(await selling()).toEqual([[3, 100]]);

    await importSelling(transact, account, "replace", [item(1, 250)]);
    await send();
    expect(await selling()).toEqual([[1, 250]]);
    await importSelling(transact, account, "replace", [item(1, 250), item(1, 300)]);
  });

  it("stops at the free limit, but always lets a list shrink", async () => {
    await importSelling(transact, account, "replace", [item(3, 100)]);
    await expect(sellCard(transact, account, item(1, 100), 3)).rejects.toMatchObject({
      status: 400,
    });
    await sellCard(transact, account, item(1, 100), 4);
    expect(await selling()).toEqual([[4, 100]]);

    const wanted = { target: { kind: "card" as const, cardId }, quantity: 5, priceCents: null };
    await importBuying(transact, account, "replace", [wanted]);
    await expect(buyCard(transact, account, { ...wanted, quantity: 1 }, 5)).rejects.toMatchObject({
      status: 400,
    });
    const [row] = await repos.storeAccounts.buying(account);
    const change = (quantity: number) =>
      assertRoomToBuy(repos.storeAccounts, account, 2, { id: row!.id, quantity });
    await expect(change(4)).resolves.toBeUndefined();
    await expect(change(6)).rejects.toMatchObject({ status: 400 });
    await importSelling(transact, account, "replace", [item(1, 250), item(1, 300)]);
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
    await sellCard(transact, second, item(1, null));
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

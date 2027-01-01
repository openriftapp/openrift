import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createRepos, createTransact } from "../../../deps.js";
import type { AppError } from "../../../errors.js";
import { PRINTING_1, PRINTING_2 } from "../../../test/fixtures/constants.js";
import { createDbContext, seedTestUser } from "../../../test/integration-context.js";
import { skipTradeSync } from "../../groups/services/card-trades.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import { loadStoreCardLists } from "./store-card-lists.js";
import {
  assertRequestsFillable,
  buyCard,
  sellCard,
  stopSelling,
  storeAccount,
} from "./store-cards.js";
import { readStoreLists, syncSelling } from "./store-list-api.js";
import { answerStoreRequest, listStoreRequests, sendStoreRequest } from "./store-requests.js";

const ownerId = crypto.randomUUID();
const playerId = crypto.randomUUID();
const otherPlayerId = crypto.randomUUID();
const ctx = createDbContext(ownerId);

describe.skipIf(!ctx)("store requests (integration)", () => {
  const { db } = ctx!;
  const repos = createRepos(db);
  const transact = createTransact(db);
  const deps = { repos, transact };
  const store = { id: "", slug: `srq-${ownerId}`, name: "SRQ Hexgate", country: null };
  const group = { id: "", slug: `srq-${ownerId.slice(0, 8)}` };
  const printingId = PRINTING_1.id;
  let account: StoreAccount;
  let orgId = "";
  let cardId = "";

  const sale = (quantity: number) =>
    sendStoreRequest(deps, {
      store,
      callerUserId: playerId,
      line: { list: "selling", printingId, condition: null, priceCents: 250, quantity },
    });
  const answer = (tradeId: string, action: "accept" | "decline" | "cancel" | "settle") =>
    answerStoreRequest(deps, { account, staffUserId: ownerId, tradeId, action });
  const forSale = async () => {
    const rows = await repos.storeAccounts.selling(account);
    return rows.flatMap((row) => row.copyIds);
  };

  beforeAll(async () => {
    await seedTestUser(db, { id: ownerId });
    await seedTestUser(db, { id: playerId });
    const org = await repos.organizations.create({
      slug: store.slug,
      name: store.name,
      ownerUserId: ownerId,
    });
    orgId = org.id;
    const row = await db
      .insertInto("stores")
      .values({ slug: store.slug, name: store.name })
      .returning("id")
      .executeTakeFirstOrThrow();
    store.id = row.id;
    await repos.storeProfiles.setOwner(store.id, orgId);
    const created = await repos.storeGroups.create(store.id, {
      name: "SRQ Zaun",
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
      .where("p.id", "=", printingId)
      .executeTakeFirstOrThrow();
    ({ cardId } = face);
    account = await storeAccount(repos, transact, store);
    await sellCard(transact, account, {
      printingId,
      quantity: 3,
      condition: null,
      priceCents: 250,
    });
  });

  afterAll(async () => {
    await db.deleteFrom("cardTrades").where("groupId", "=", group.id).execute();
    await db.deleteFrom("friendGroups").where("id", "=", group.id).execute();
    await db.deleteFrom("stores").where("id", "=", store.id).execute();
    await repos.organizations.deleteById(orgId);
    await db.deleteFrom("users").where("id", "in", [ownerId, playerId, otherPlayerId]).execute();
  });

  it("keeps the store's account out of the group's members", async () => {
    const members = await repos.friendGroups.listMembers(group.id);
    expect(members.map((member) => member.userId)).not.toContain(account.userId);
  });

  it("shows the store on a member's lists until the member hides it, and never to staff", async () => {
    const shown = await repos.storeRequests.shownOnListsOf(playerId);
    expect(shown.map((row) => row.id)).toEqual([store.id]);
    expect(await repos.storeRequests.shownOnListsOf(ownerId)).toEqual([]);

    const second = await repos.storeGroups.create(store.id, {
      name: "SRQ Piltover",
      slug: `${group.slug}-2`,
      description: null,
      code: null,
      isOpen: true,
    });
    await db
      .insertInto("friendGroupMembers")
      .values({ groupId: second.id, userId: playerId, role: "member" })
      .execute();
    const choose = (choice: { isShowingOnLists?: boolean; isGettingStockEmails?: boolean }) =>
      repos.storeRequests.setMemberChoice(playerId, store.id, choice);
    const mine = async () => {
      const rows = await repos.storeRequests.stockNoticeRecipients();
      return rows.filter((row) => row.userId === playerId);
    };

    await choose({ isShowingOnLists: false });
    expect(await repos.storeRequests.shownOnListsOf(playerId)).toEqual([]);
    await choose({ isShowingOnLists: true });
    expect(await repos.storeRequests.shownOnListsOf(playerId)).toHaveLength(1);
    expect(await mine()).toEqual([]);

    await choose({ isGettingStockEmails: true });
    expect(await mine()).toMatchObject([{ storeId: store.id, storeSlug: store.slug }]);
    expect(await repos.storeRequests.memberChoice(playerId, store.id)).toEqual({
      isShowingOnLists: true,
      isGettingStockEmails: true,
    });

    await repos.userPreferences.upsert(playerId, { emailNotifications: { storeStock: false } });
    expect(await mine()).toEqual([]);
    await repos.userPreferences.upsert(playerId, { emailNotifications: { storeStock: true } });
    await choose({ isShowingOnLists: false });
    expect(await mine()).toEqual([]);
    await choose({ isShowingOnLists: true });

    await repos.storeRequests.stopStockEmailsOfOtherStores(playerId, store.id);
    expect(await mine()).toHaveLength(1);
    await repos.storeRequests.stopStockEmailsOfOtherStores(playerId, crypto.randomUUID());
    expect(await mine()).toEqual([]);

    await db.deleteFrom("friendGroups").where("id", "=", second.id).execute();
  });

  it("sells a requested card: staff accept, both hand over, the stock shrinks", async () => {
    const sent = await sale(2);
    expect(sent).toMatchObject({ role: "receiver", status: "pending", quantity: 2 });

    const accepted = await answer(sent.id, "accept");
    expect(accepted).toMatchObject({
      status: "reserved",
      role: "giver",
      staffName: expect.any(String),
      condition: null,
      priceCents: 250,
    });
    const shown = await loadStoreCardLists(repos, store, playerId);
    expect(shown.selling?.map((row) => [row.quantity, row.request])).toEqual([
      [1, { status: "reserved", quantity: 2 }],
    ]);

    await answer(sent.id, "settle");
    await skipTradeSync(transact, sent.id, playerId, { requestId: crypto.randomUUID() });
    const [request] = await listStoreRequests(repos, account, [sent.id]);
    expect(request).toMatchObject({ status: "completed" });
    expect(await forSale()).toHaveLength(1);
  });

  it("refuses to take a card off the list while a request for it is open", async () => {
    const sent = await sale(1);
    const refusal = (await stopSelling(transact, account, await forSale()).catch(
      (error: unknown) => error,
    )) as AppError;
    expect(refusal.status).toBe(409);
    expect(await forSale()).toHaveLength(1);
    await answer(sent.id, "decline");
  });

  it("keeps a requested copy when the store's own system drops its line", async () => {
    const sent = await sale(1);
    const line = { id: printingId, condition: null, priceCents: 250 };
    const dropped = await syncSelling(deps, account, [{ ...line, quantity: 0 }], "sent-lines");
    expect(dropped).toMatchObject({ removed: 0, held: 1 });
    expect(await forSale()).toHaveLength(1);

    const byCode = { card: "ogs-001", finish: "normal", language: "EN" };
    const raised = await syncSelling(
      deps,
      account,
      [{ ...byCode, condition: null, priceCents: 250, quantity: 2 }],
      "all",
    );
    expect(raised).toMatchObject({ added: 1, removed: 0, held: 0, skipped: [] });
    const lists = await readStoreLists(repos, account, store.name);
    expect(lists.selling).toMatchObject([{ card: "OGS-001", quantity: 2, reserved: 0 }]);

    await seedTestUser(db, { id: otherPlayerId });
    await db
      .insertInto("friendGroupMembers")
      .values({ groupId: group.id, userId: otherPlayerId, role: "member" })
      .execute();
    const second = await sendStoreRequest(deps, {
      store,
      callerUserId: otherPlayerId,
      line: { list: "selling", printingId, condition: null, priceCents: 250, quantity: 2 },
    });
    const offList = await syncSelling(deps, account, [], "all");
    expect(offList).toMatchObject({ added: 0, removed: 0, held: 2 });

    const repriced = await syncSelling(
      deps,
      account,
      [{ ...line, priceCents: 300, quantity: 2 }],
      "all",
    );
    expect(repriced).toMatchObject({ added: 0, changed: 0, removed: 0, held: 2 });
    expect(await forSale()).toHaveLength(2);

    await answer(sent.id, "decline");
    await answer(second.id, "decline");
    await db.deleteFrom("friendGroupMembers").where("userId", "=", otherPlayerId).execute();
    const lowered = await syncSelling(deps, account, [{ ...line, quantity: 1 }], "sent-lines");
    expect(lowered).toMatchObject({ removed: 1, held: 0 });
    expect(await forSale()).toHaveLength(1);
  });

  it("ties a request to its condition and price, and never hands over another copy", async () => {
    const played = {
      printingId: PRINTING_2.id,
      quantity: 1,
      condition: "excellent",
      priceCents: 600,
    };
    const mint = { ...played, condition: "near-mint", priceCents: 1000 };
    await sellCard(transact, account, played);
    await sellCard(transact, account, mint);
    const sent = await sendStoreRequest(deps, {
      store,
      callerUserId: playerId,
      line: { list: "selling", ...mint },
    });
    const rows = await repos.storeAccounts.selling(account);
    const copiesOf = (condition: string) =>
      rows.find((row) => row.printingId === PRINTING_2.id && row.condition === condition)
        ?.copyIds ?? [];

    const removal = (await stopSelling(transact, account, copiesOf("near-mint")).catch(
      (error: unknown) => error,
    )) as AppError;
    expect(removal.status).toBe(409);
    const reprice = (await transact(async (trxRepos) => {
      await trxRepos.storeAccounts.priceCopies(account, copiesOf("near-mint"), 1200);
      await assertRequestsFillable(trxRepos, account);
    }).catch((error: unknown) => error)) as AppError;
    expect(reprice.status).toBe(409);

    await repos.storeAccounts.setVisibility(store.id, "selling", "private");
    const accepted = await answer(sent.id, "accept");
    await repos.storeAccounts.setVisibility(store.id, "selling", "groups");
    expect(accepted).toMatchObject({
      status: "reserved",
      condition: "near-mint",
      priceCents: 1000,
    });
    const pins = await repos.cardTrades.listReservationsForCopies([
      ...copiesOf("near-mint"),
      ...copiesOf("excellent"),
    ]);
    expect(pins.map((pin) => pin.copyId)).toEqual(copiesOf("near-mint"));
    await stopSelling(transact, account, copiesOf("excellent"));
  });

  it("refuses a request for more copies than are free", async () => {
    const refusal = (await sale(2).catch((error: unknown) => error)) as AppError;
    expect(refusal.status).toBe(409);
  });

  it("buys an offered card and takes it off the cards the store wants", async () => {
    await buyCard(transact, account, {
      target: { kind: "card", cardId },
      quantity: 2,
      priceCents: 100,
    });
    const list = await repos.lists.create({
      userId: playerId,
      name: "SRQ trade",
      intent: "trade",
      kind: "copy",
      rules: [],
      ruleCombine: null,
      defaultPricePref: null,
      defaultPriceAbsoluteCents: null,
      defaultTradeType: null,
      currency: null,
    });
    await repos.friendGroups.share(group.id, list.id, playerId);
    const box = await repos.collections.create({
      userId: playerId,
      name: "SRQ box",
      description: null,
      groupId: null,
      isInbox: false,
      sortOrder: 1,
    });
    const [copy] = await repos.copies.insertBatch([{ printingId, collectionId: box.id }]);
    await repos.lists.bulkCreateEntries("copy", [
      {
        cardId: null,
        printingId: null,
        tradeType: null,
        pricePref: null,
        priceAbsoluteCents: null,
        listId: list.id,
        userId: playerId,
        kind: "copy",
        copyId: copy!.id,
        quantity: 1,
      },
    ]);
    const shown = await loadStoreCardLists(repos, store, playerId);
    expect(shown.buying?.[0]?.offerable).toEqual([{ printingId, quantity: 1 }]);

    const sent = await sendStoreRequest(deps, {
      store,
      callerUserId: playerId,
      line: { list: "buying", wantedPrintingId: null, cardId, printingId, quantity: 1 },
    });
    expect(sent).toMatchObject({ role: "giver", status: "pending" });
    await answer(sent.id, "accept");
    await skipTradeSync(transact, sent.id, playerId, { requestId: crypto.randomUUID() });
    await answer(sent.id, "settle");

    const wanted = await repos.storeAccounts.buying(account);
    expect(wanted.map((row) => row.quantity)).toEqual([1]);
  });

  it("cancels the open requests of a group the store lets go, except one half handed over", async () => {
    const sent = await sale(1);
    await answer(sent.id, "accept");
    const all = await listStoreRequests(repos, account);
    const second = all.find(
      (request) => request.printingId === PRINTING_2.id && request.status === "reserved",
    );
    expect(second).toBeDefined();
    await answer(second!.id, "settle");
    await db
      .updateTable("friendGroups")
      .set({ storeId: null })
      .where("id", "=", group.id)
      .execute();

    const trade = await repos.cardTrades.getById(sent.id);
    expect(trade?.status).toBe("cancelled");
    expect(await repos.cardTrades.listReservationsForCopies(await forSale())).toEqual([]);
    const kept = await repos.cardTrades.getById(second!.id);
    expect(kept?.status).toBe("reserved");
  });
});

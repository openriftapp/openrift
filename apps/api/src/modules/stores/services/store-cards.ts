import { STORE_CARD_STOCK_MAX } from "@openrift/shared/contracts/store-cards";
import type { StoreCurrency } from "@openrift/shared/types/api/store-cards";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest } from "../../../errors.js";
import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { addCopies, disposeCopies } from "../../collections/services/copies.js";
import { consentedTradeCancels } from "../../groups/services/trade-supply.js";
import type { StoreAccount } from "../repositories/store-accounts.js";

const DOLLAR_COUNTRIES: ReadonlySet<string> = new Set(["US", "CA"]);

interface AccountStore {
  id: string;
  name: string;
  country: string | null;
}

/** The store's account, created on first use. */
export async function storeAccount(
  repos: Repos,
  transact: Transact,
  store: AccountStore,
): Promise<StoreAccount> {
  const existing = await repos.storeAccounts.get(store.id);
  if (existing !== undefined) {
    return existing;
  }
  return await transact(async ({ collections, lists, storeAccounts }) => {
    await storeAccounts.lockStore(store.id);
    const created = await storeAccounts.get(store.id);
    if (created !== undefined) {
      return created;
    }
    const userId = await storeAccounts.createUser(store.name);
    const currency: StoreCurrency = DOLLAR_COUNTRIES.has(store.country ?? "") ? "USD" : "EUR";
    const shared = { userId, currency, defaultTradeType: "money" as const };
    const stock = await collections.create({
      userId,
      name: "For sale",
      description: null,
      groupId: null,
      isInbox: false,
      sortOrder: 1,
    });
    const sell = await lists.create({ ...shared, name: "For sale", intent: "trade", kind: "copy" });
    const buyCards = await lists.create({
      ...shared,
      name: "Wanted",
      intent: "wish",
      kind: "card",
    });
    const buyPrintings = await lists.create({
      ...shared,
      name: "Wanted versions",
      intent: "wish",
      kind: "printing",
    });
    return await storeAccounts.insert({
      storeId: store.id,
      userId,
      stockCollectionId: stock.id,
      sellListId: sell.id,
      buyCardListId: buyCards.id,
      buyPrintingListId: buyPrintings.id,
    });
  });
}

export async function sellCards(
  transact: Transact,
  account: StoreAccount,
  item: {
    printingId: string;
    quantity: number;
    condition: string | null;
    priceCents: number | null;
  },
): Promise<void> {
  await transact(async (repos) => {
    const [printing] = await repos.lists.printingCardIds([item.printingId]);
    assertFound(printing, "Card not found");
    await repos.storeAccounts.lockStore(account.storeId);
    const forSale = await repos.storeAccounts.countForSale(account, item.printingId);
    if (forSale + item.quantity > STORE_CARD_STOCK_MAX) {
      throw badRequest(`A store can list ${STORE_CARD_STOCK_MAX} copies of one printing`);
    }
    const copies = await addCopies(
      repos,
      (run) => run(repos),
      account.userId,
      Array.from({ length: item.quantity }, () => ({
        printingId: item.printingId,
        collectionId: account.stockCollectionId,
        condition: item.condition,
      })),
    );
    await repos.lists.bulkCreateEntries(
      "copy",
      copies.map((copy) => ({
        listId: account.sellListId,
        userId: account.userId,
        kind: "copy" as const,
        cardId: null,
        printingId: null,
        copyId: copy.id,
        quantity: 1,
        pricePref: item.priceCents === null ? null : ("absolute" as const),
        priceAbsoluteCents: item.priceCents,
        tradeType: null,
      })),
    );
  });
}

/** Deletes the copies, which takes them off the sell list too. */
export async function stopSelling(
  repos: Repos,
  transact: Transact,
  account: StoreAccount,
  copyIds: string[],
): Promise<void> {
  // The account can also write to the shared collections of its groups.
  assertExisted(await repos.storeAccounts.areForSale(account, copyIds), "Card not found");
  await disposeCopies(transact, account.userId, copyIds, consentedTradeCancels());
}

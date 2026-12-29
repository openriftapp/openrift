import { storeCardsContract } from "@openrift/shared/contracts/store-cards";
import type { StoreCardsResponse } from "@openrift/shared/types/api/store-cards";
import { implement } from "@orpc/server";

import { badRequest, notFound } from "../../../errors.js";
import { assertExisted } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { loadManagedStore } from "../lib/managed-store.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import { sellCards, stopSelling, storeAccount } from "../services/store-cards.js";

const os = implement(storeCardsContract).$context<ApiContext>().use(requireAuthedUser);

/** The way in to a store's account: only for the people who manage the store, checked every time. */
async function accountFor(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<StoreAccount> {
  const store = await loadManagedStore(context, slug);
  return await storeAccount(context.repos, context.transact, store);
}

export const storeCardsRouter = {
  get: os.get.handler(async ({ input, context }): Promise<StoreCardsResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const { storeAccounts } = context.repos;
    const account = await storeAccount(context.repos, context.transact, store);
    const [currency, selling, buying] = await Promise.all([
      storeAccounts.currencyOf(account),
      storeAccounts.selling(account),
      storeAccounts.buying(account),
    ]);
    return {
      storeName: store.name,
      currency: currency === "USD" ? "USD" : "EUR",
      sellingVisibility: account.sellingVisibility,
      buyingVisibility: account.buyingVisibility,
      selling: selling.map((row) => ({ ...row, listedAt: row.listedAt.toISOString() })),
      buying: buying.map((row) => ({ ...row, listedAt: row.listedAt.toISOString() })),
    };
  }),

  setCurrency: os.setCurrency.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    await context.repos.storeAccounts.setCurrency(account, input.currency);
  }),

  setVisibility: os.setVisibility.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    await context.repos.storeAccounts.setVisibility(account.storeId, input.list, input.visibility);
  }),

  sell: os.sell.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...item } = input;
    const account = await accountFor(context, slug);
    if (item.condition !== null) {
      const { conditions } = await context.repos.enums.all();
      if (!conditions.some((row) => row.slug === item.condition)) {
        throw badRequest("Unknown condition");
      }
    }
    await sellCards(context.transact, account, item);
  }),

  setSellingPrice: os.setSellingPrice.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    const updated = await context.repos.storeAccounts.priceCopies(
      account,
      input.copyIds,
      input.priceCents,
    );
    assertExisted(updated > 0, "Card not found");
  }),

  stopSelling: os.stopSelling.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    await stopSelling(context.repos, context.transact, account, input.copyIds);
  }),

  buy: os.buy.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    const { lists, storeAccounts } = context.repos;
    const { target } = input;
    let isKnown: boolean;
    if (target.kind === "card") {
      isKnown = await storeAccounts.cardExists(target.cardId);
    } else {
      const printings = await lists.printingCardIds([target.printingId]);
      isKnown = printings.length > 0;
    }
    if (!isKnown) {
      throw notFound("Card not found");
    }
    await storeAccounts.addWanted(
      account,
      target.kind === "card" ? { cardId: target.cardId } : { printingId: target.printingId },
      input.quantity,
      input.priceCents,
    );
  }),

  updateBuying: os.updateBuying.handler(async ({ input, context }): Promise<void> => {
    const { slug, id, ...changes } = input;
    const account = await accountFor(context, slug);
    const updated = await context.repos.storeAccounts.updateWanted(account, id, changes);
    assertExisted(updated, "Card not found");
  }),

  stopBuying: os.stopBuying.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    const deleted = await context.repos.storeAccounts.deleteWanted(account, input.id);
    assertExisted(deleted, "Card not found");
  }),
};

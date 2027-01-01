import { storeCardsContract } from "@openrift/shared/contracts/store-cards";
import type { StoreImportResult } from "@openrift/shared/contracts/store-cards";
import { FREE_LIST_CARDS_MAX } from "@openrift/shared/store-pro";
import type { StoreCardsResponse } from "@openrift/shared/types/api/store-cards";
import { implement } from "@orpc/server";

import type { Repos } from "../../../deps.js";
import { badRequest, forbidden } from "../../../errors.js";
import { assertExisted } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { hasOrgRole } from "../../tournaments/lib/org-access.js";
import { loadManagedStore } from "../lib/managed-store.js";
import { loadStorePro } from "../lib/store-pro.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import {
  assertRequestsFillable,
  assertRoomToBuy,
  buyCard,
  importBuying,
  importSelling,
  sellCard,
  stopSelling,
  storeAccount,
} from "../services/store-cards.js";

const os = implement(storeCardsContract).$context<ApiContext>().use(requireAuthedUser);

/** The way in to a store's account: only for the people who manage the store, checked every time. */
async function accountFor(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<StoreAccount> {
  const store = await loadManagedStore(context, slug);
  return await storeAccount(context.repos, context.transact, store);
}

/** One change to a store's lists at a time, so that an upload never meets half of another. */
async function withStoreLock<T>(
  context: ApiContext,
  account: StoreAccount,
  change: (storeAccounts: Repos["storeAccounts"]) => Promise<T>,
): Promise<T> {
  return await context.transact(async ({ storeAccounts }) => {
    await storeAccounts.lockStore(account.storeId);
    return await change(storeAccounts);
  });
}

async function assertConditions(
  repos: Repos,
  conditions: readonly (string | null)[],
): Promise<void> {
  const given = new Set(conditions.filter((condition) => condition !== null));
  if (given.size === 0) {
    return;
  }
  const { conditions: known } = await repos.enums.all();
  const slugs = new Set(known.map((row) => row.slug));
  if (![...given].every((condition) => slugs.has(condition))) {
    throw badRequest("Unknown condition");
  }
}

/** With the cards each list may hold, or null without a limit. */
async function accountToFill(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<{ account: StoreAccount; cardLimit: number | null }> {
  const store = await loadManagedStore(context, slug);
  const [account, storePro] = await Promise.all([
    storeAccount(context.repos, context.transact, store),
    loadStorePro(context.repos, store),
  ]);
  return { account, cardLimit: storePro.status === "free" ? FREE_LIST_CARDS_MAX : null };
}

async function accountToUpload(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<StoreAccount> {
  const { account, cardLimit } = await accountToFill(context, slug);
  if (cardLimit !== null) {
    throw forbidden("Uploading files is part of Store Pro");
  }
  return account;
}

export const storeCardsRouter = {
  get: os.get.handler(async ({ input, context }): Promise<StoreCardsResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const { storeAccounts } = context.repos;
    const account = await storeAccount(context.repos, context.transact, store);
    const [storePro, currency, selling, buying] = await Promise.all([
      loadStorePro(context.repos, store),
      storeAccounts.currencyOf(account),
      storeAccounts.selling(account),
      storeAccounts.buying(account),
    ]);
    return {
      storeName: store.name,
      storePro,
      currency: currency === "USD" ? "USD" : "EUR",
      sellingVisibility: account.sellingVisibility,
      buyingVisibility: account.buyingVisibility,
      canManageApiKeys: hasOrgRole(store.viewerRole, "owner"),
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
    const { account, cardLimit } = await accountToFill(context, slug);
    await assertConditions(context.repos, [item.condition]);
    await sellCard(context.transact, account, item, cardLimit);
  }),

  importSelling: os.importSelling.handler(
    async ({ input, context }): Promise<StoreImportResult> => {
      const account = await accountToUpload(context, input.slug);
      await assertConditions(
        context.repos,
        input.lines.map((line) => line.condition),
      );
      return await importSelling(
        context.transact,
        account,
        input.mode,
        input.lines,
        input.expected,
        input.batchId,
      );
    },
  ),

  setSellingPrice: os.setSellingPrice.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    const updated = await context.transact(async (repos) => {
      await repos.storeAccounts.lockStore(account.storeId);
      const changed = await repos.storeAccounts.priceCopies(
        account,
        input.copyIds,
        input.priceCents,
      );
      await assertRequestsFillable(repos, account);
      return changed;
    });
    assertExisted(updated > 0, "Card not found");
  }),

  stopSelling: os.stopSelling.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    await stopSelling(context.transact, account, input.copyIds);
  }),

  buy: os.buy.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...line } = input;
    const { account, cardLimit } = await accountToFill(context, slug);
    await buyCard(context.transact, account, line, cardLimit);
  }),

  importBuying: os.importBuying.handler(async ({ input, context }): Promise<StoreImportResult> => {
    const account = await accountToUpload(context, input.slug);
    return await importBuying(context.transact, account, input.mode, input.lines, input.expected);
  }),

  updateBuying: os.updateBuying.handler(async ({ input, context }): Promise<void> => {
    const { slug, id, ...changes } = input;
    const { account, cardLimit } = await accountToFill(context, slug);
    const updated = await withStoreLock(context, account, async (accounts) => {
      if (changes.quantity !== undefined && cardLimit !== null) {
        await assertRoomToBuy(accounts, account, cardLimit, { id, quantity: changes.quantity });
      }
      return await accounts.updateWanted(account, id, changes);
    });
    assertExisted(updated, "Card not found");
  }),

  stopBuying: os.stopBuying.handler(async ({ input, context }): Promise<void> => {
    const account = await accountFor(context, input.slug);
    const deleted = await withStoreLock(context, account, (accounts) =>
      accounts.deleteWanted(account, [input.id]),
    );
    assertExisted(deleted > 0, "Card not found");
  }),
};

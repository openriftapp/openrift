import {
  MAX_API_KEYS_PER_STORE,
  STORE_API_CALLS_PER_HOUR,
  STORE_API_KEY_PERMISSIONS,
} from "@openrift/shared/api-key-scopes";
import { storeApiKeysContract, storeListApiContract } from "@openrift/shared/contracts";
import { HOUR_MS } from "@openrift/shared/format-date";
import type {
  StoreApiKey,
  StoreListSyncResult,
  StoreListsResponse,
} from "@openrift/shared/types/api/store-cards";
import { implement } from "@orpc/server";
import type { Hono } from "hono";
import { rateLimiter } from "hono-rate-limiter";

import { conflict, forbidden } from "../../../errors.js";
import { assertExisted } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { orpcErrorResponse } from "../../../orpc/error-body.js";
import type { Variables } from "../../../types.js";
import { hasOrgRole } from "../../tournaments/lib/org-access.js";
import type { ApiKeyRow } from "../../users/repositories/api-keys.js";
import type { ManagedStore } from "../lib/managed-store.js";
import { loadManagedStore } from "../lib/managed-store.js";
import { loadStorePro } from "../lib/store-pro.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import { storeAccount } from "../services/store-cards.js";
import { readStoreLists, syncBuying, syncSelling } from "../services/store-list-api.js";

const NEEDS_STORE_PRO =
  "Keeping the lists up to date from the store's own system is part of Store Pro";

/** The store a key belongs to. A person's session or key never gets here. */
async function storeOfKey(
  context: ApiContext & { userId: string },
): Promise<{ account: StoreAccount; name: string }> {
  const { repos } = context;
  const account = await repos.storeListSync.accountOfUser(context.userId);
  const store = account === undefined ? undefined : await repos.storePages.getById(account.storeId);
  if (account === undefined || store === undefined) {
    throw forbidden("Only a store's own API key reaches its lists");
  }
  const storePro = await loadStorePro(repos, store);
  if (storePro.status === "free") {
    throw forbidden(NEEDS_STORE_PRO);
  }
  return { account, name: store.name };
}

const listApi = implement(storeListApiContract).$context<ApiContext>().use(requireAuthedUser);

export const storeListApiRouter = {
  get: listApi.get.handler(async ({ context }): Promise<StoreListsResponse> => {
    const { account, name } = await storeOfKey(context);
    return await readStoreLists(context.repos, account, name);
  }),

  replaceSelling: listApi.replaceSelling.handler(
    async ({ input, context }): Promise<StoreListSyncResult> => {
      const { account } = await storeOfKey(context);
      return await syncSelling(context, account, input.lines, "all");
    },
  ),

  setSellingLines: listApi.setSellingLines.handler(
    async ({ input, context }): Promise<StoreListSyncResult> => {
      const { account } = await storeOfKey(context);
      return await syncSelling(context, account, input.lines, "sent-lines");
    },
  ),

  replaceBuying: listApi.replaceBuying.handler(
    async ({ input, context }): Promise<StoreListSyncResult> => {
      const { account } = await storeOfKey(context);
      return await syncBuying(context, account, input.lines, "all");
    },
  ),

  setBuyingLines: listApi.setBuyingLines.handler(
    async ({ input, context }): Promise<StoreListSyncResult> => {
      const { account } = await storeOfKey(context);
      return await syncBuying(context, account, input.lines, "sent-lines");
    },
  ),
};

function toStoreApiKey(row: Omit<ApiKeyRow, "permissions" | "expiresAt">): StoreApiKey {
  return {
    id: row.id,
    name: row.name,
    start: row.start,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastRequest?.toISOString() ?? null,
  };
}

/** The store and its account, for its owners only: a key acts for the whole store. */
async function storeOfOwner(
  context: ApiContext & { userId: string },
  slug: string,
): Promise<{ store: ManagedStore; account: StoreAccount }> {
  const store = await loadManagedStore(context, slug);
  if (!hasOrgRole(store.viewerRole, "owner")) {
    throw forbidden("Only the store's owners manage its API keys");
  }
  return { store, account: await storeAccount(context.repos, context.transact, store) };
}

const keys = implement(storeApiKeysContract).$context<ApiContext>().use(requireAuthedUser);

export const storeApiKeysRouter = {
  list: keys.list.handler(async ({ input, context }): Promise<{ items: StoreApiKey[] }> => {
    const { account } = await storeOfOwner(context, input.slug);
    const rows = await context.repos.apiKeys.listActiveForUser(account.userId, new Date());
    return { items: rows.map((row) => toStoreApiKey(row)) };
  }),

  create: keys.create.handler(
    async ({ input, context }): Promise<{ key: StoreApiKey; token: string }> => {
      const { store, account } = await storeOfOwner(context, input.slug);
      const storePro = await loadStorePro(context.repos, store);
      if (storePro.status === "free") {
        throw forbidden(NEEDS_STORE_PRO);
      }
      const active = await context.repos.apiKeys.listActiveForUser(account.userId, new Date());
      if (active.length >= MAX_API_KEYS_PER_STORE) {
        throw conflict("Key limit reached");
      }
      const created = await context.auth.api.createApiKey({
        body: {
          userId: account.userId,
          name: input.name,
          permissions: STORE_API_KEY_PERMISSIONS,
          rateLimitEnabled: false,
        },
      });
      return {
        key: toStoreApiKey({
          id: created.id,
          name: created.name,
          start: created.start,
          createdAt: new Date(created.createdAt),
          lastRequest: null,
        }),
        token: created.key,
      };
    },
  ),

  revoke: keys.revoke.handler(async ({ input, context }): Promise<void> => {
    const { account } = await storeOfOwner(context, input.slug);
    const removed = await context.repos.apiKeys.deleteForUser(input.keyId, account.userId);
    assertExisted(removed, "Key not found");
  }),
};

/**
 * In-memory, per API process, a fixed window per key. The key plugin's own limit restarts only
 * after an hour without a call, which a system that syncs all day never has.
 */
export function mountStoreListApiLimit(app: Hono<{ Variables: Variables }>): void {
  const limiter = rateLimiter<{ Variables: Variables }>({
    windowMs: HOUR_MS,
    limit: STORE_API_CALLS_PER_HOUR,
    standardHeaders: "draft-6",
    skip: (c) => c.req.header("x-api-key") === undefined,
    keyGenerator: (c) => c.req.header("x-api-key") ?? "",
    handler: (c) =>
      orpcErrorResponse(
        c,
        "TOO_MANY_REQUESTS",
        `A key allows ${STORE_API_CALLS_PER_HOUR} calls an hour. Please try again later.`,
      ),
  });
  app.use("/api/v1/store-lists", limiter);
  app.use("/api/v1/store-lists/*", limiter);
}

import { storeRequestsContract } from "@openrift/shared/contracts/store-requests";
import type {
  StoreRequest,
  StoreRequestListResponse,
} from "@openrift/shared/contracts/store-requests";
import type { CardTradeResponse } from "@openrift/shared/types/api/card-trade";
import { implement } from "@orpc/server";

import { notFound } from "../../../errors.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { loadManagedStore } from "../lib/managed-store.js";
import type { StoreRequestAction } from "../services/store-requests.js";
import { answerStoreRequest, listStoreRequests } from "../services/store-requests.js";

const os = implement(storeRequestsContract).$context<ApiContext>().use(requireAuthedUser);

async function answer(
  context: ApiContext & { userId: string },
  input: { slug: string; id: string },
  action: StoreRequestAction,
): Promise<StoreRequest> {
  const store = await loadManagedStore(context, input.slug);
  const account = await context.repos.storeAccounts.get(store.id);
  if (account === undefined) {
    throw notFound("Request not found");
  }
  return await answerStoreRequest(context, {
    account,
    staffUserId: context.userId,
    tradeId: input.id,
    action,
  });
}

export const storeRequestsRouter = {
  send: os.send.handler(async ({ input, context }): Promise<CardTradeResponse> => {
    const store = await context.repos.storePages.getBySlug(input.slug);
    if (store === undefined || store.isHidden || store.orgId === null) {
      throw notFound("Store not found");
    }
    return await context.services.sendStoreRequest(
      { repos: context.repos, transact: context.transact },
      { store, callerUserId: context.userId, line: input.line },
    );
  }),

  list: os.list.handler(async ({ input, context }): Promise<StoreRequestListResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const account = await context.repos.storeAccounts.get(store.id);
    return { items: account === undefined ? [] : await listStoreRequests(context.repos, account) };
  }),

  accept: os.accept.handler(({ input, context }) => answer(context, input, "accept")),
  decline: os.decline.handler(({ input, context }) => answer(context, input, "decline")),
  cancel: os.cancel.handler(({ input, context }) => answer(context, input, "cancel")),
  settle: os.settle.handler(({ input, context }) => answer(context, input, "settle")),
};

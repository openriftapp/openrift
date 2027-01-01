import {
  publicStoreCardsContract,
  storesOnListsContract,
} from "@openrift/shared/contracts/store-cards";
import type { StoreCardListsResponse } from "@openrift/shared/types/api/store-cards";
import { implement } from "@orpc/server";

import { requireAuthedUser, requireUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { loadStoreCardLists, loadStoresOnLists } from "../services/store-card-lists.js";

const os = implement(publicStoreCardsContract).$context<ApiContext>().use(requireUser);

export const publicStoreCardsRouter = {
  lists: os.lists.handler(async ({ input, context, errors }): Promise<StoreCardListsResponse> => {
    const store = await context.repos.storePages.getBySlug(input.slug);
    if (store === undefined || store.isHidden || store.orgId === null) {
      throw errors.NOT_FOUND();
    }
    const viewer = await context.loadUser();
    return await loadStoreCardLists(context.repos, store, viewer?.id ?? null);
  }),
};

const onLists = implement(storesOnListsContract).$context<ApiContext>().use(requireAuthedUser);

export const storesOnListsRouter = {
  get: onLists.get.handler(async ({ context }) => ({
    stores: await loadStoresOnLists(context.repos, context.userId),
  })),
};

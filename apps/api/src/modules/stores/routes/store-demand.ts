import { storeDemandContract } from "@openrift/shared/contracts/store-demand";
import { todayUtc } from "@openrift/shared/format-date";
import type {
  StoreDemandOfferersResponse,
  StoreDemandResponse,
} from "@openrift/shared/types/api/store-demand";
import { implement } from "@orpc/server";

import { forbidden } from "../../../errors.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { loadManagedStore } from "../lib/managed-store.js";
import { loadStorePro } from "../lib/store-pro.js";
import { loadOfferers, loadStoreDemand } from "../services/store-demand.js";

const os = implement(storeDemandContract).$context<ApiContext>().use(requireAuthedUser);

export const storeDemandRouter = {
  get: os.get.handler(async ({ input, context }): Promise<StoreDemandResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const { status } = await loadStorePro(context.repos, store);
    return await loadStoreDemand(context.repos, store, status !== "free");
  }),

  offerers: os.offerers.handler(
    async ({ input, context }): Promise<StoreDemandOfferersResponse> => {
      const store = await loadManagedStore(context, input.slug);
      const { status } = await loadStorePro(context.repos, store);
      if (status === "free") {
        throw forbidden("This is part of Store Pro");
      }
      return await loadOfferers(context.repos, store.id, input.cardId);
    },
  ),

  recordUsage: os.recordUsage.handler(async ({ input, context }): Promise<void> => {
    const store = await loadManagedStore(context, input.slug);
    await context.repos.storeUsage.record(store.id, todayUtc(), input.action);
  }),
};

import { STORE_PAST_EVENTS_PAGE_SIZE, storesContract } from "@openrift/shared/contracts/stores";
import type {
  StoreDetailResponse,
  StorePastEventsResponse,
} from "@openrift/shared/types/api/store";
import { implement } from "@orpc/server";

import type { Repos } from "../../../deps.js";
import { requireUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { storeTimeZone } from "../lib/store-clock.js";
import { toPastEvent, toStore, toUpcomingEvent } from "../lib/store-presenters.js";

const os = implement(storesContract).$context<ApiContext>().use(requireUser);

async function pastEventsPage(
  repos: Repos,
  storeId: string,
  page: number,
): Promise<StorePastEventsResponse> {
  const { rows, total } = await repos.storePages.pastEvents(storeId, {
    limit: STORE_PAST_EVENTS_PAGE_SIZE,
    offset: (page - 1) * STORE_PAST_EVENTS_PAGE_SIZE,
  });
  return { items: rows.map((row) => toPastEvent(row)), total };
}

export const storesRouter = {
  store: os.store.handler(async ({ input, context, errors }): Promise<StoreDetailResponse> => {
    const row = await context.repos.storePages.getBySlug(input.slug);
    if (row === undefined || row.isHidden) {
      throw errors.NOT_FOUND();
    }
    const [upcoming, past] = await Promise.all([
      context.repos.storePages.listedEvents(row.id, 0),
      pastEventsPage(context.repos, row.id, 1),
    ]);
    const timeZone = storeTimeZone(row.latitude, row.longitude);
    return {
      store: toStore(row),
      upcoming: upcoming.map((event) => toUpcomingEvent(event, timeZone)),
      past,
    };
  }),

  pastEvents: os.pastEvents.handler(
    async ({ input, context, errors }): Promise<StorePastEventsResponse> => {
      const row = await context.repos.storePages.getBySlug(input.slug);
      if (row === undefined || row.isHidden) {
        throw errors.NOT_FOUND();
      }
      return await pastEventsPage(context.repos, row.id, input.page);
    },
  ),
};

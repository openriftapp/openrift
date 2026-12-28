import { storesContract } from "@openrift/shared/contracts/stores";
import { STORE_PAST_EVENTS_PAGE_SIZE } from "@openrift/shared/store-page-size";
import type {
  StoreDetailResponse,
  StorePastEventsResponse,
  StoreSearchResponse,
} from "@openrift/shared/types/api/store";
import { implement } from "@orpc/server";

import type { Repos } from "../../../deps.js";
import { requireUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { storeTimeZone } from "../lib/store-clock.js";
import {
  toPastEvent,
  toSearchResult,
  toStore,
  toStoreProfile,
  toUpcomingEvent,
} from "../lib/store-presenters.js";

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
  search: os.search.handler(async ({ input, context }): Promise<StoreSearchResponse> => {
    const rows = await context.repos.storePages.search(input.q);
    return { items: rows.map((row) => toSearchResult(row)) };
  }),

  nearby: os.nearby.handler(async ({ input, context }): Promise<StoreSearchResponse> => {
    const rows = await context.repos.storePages.nearby(input.latitude, input.longitude);
    return { items: rows.map((row) => toSearchResult(row)) };
  }),

  store: os.store.handler(async ({ input, context, errors }): Promise<StoreDetailResponse> => {
    const row = await context.repos.storePages.getBySlug(input.slug);
    if (row === undefined || row.isHidden) {
      throw errors.NOT_FOUND();
    }
    const { storePages, storeGroups, storeProfiles } = context.repos;
    const isManaged = row.orgId !== null;
    const [upcoming, past, profile, groups] = await Promise.all([
      storePages.listedEvents(row.id, 0),
      pastEventsPage(context.repos, row.id, 1),
      isManaged ? storeProfiles.get(row.id) : undefined,
      isManaged ? storeGroups.listForStore(row.id) : [],
    ]);
    const timeZone = storeTimeZone(row.latitude, row.longitude);
    return {
      store: { ...toStore(row), website: profile?.website ?? row.website },
      profile: isManaged ? toStoreProfile(profile, groups) : null,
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

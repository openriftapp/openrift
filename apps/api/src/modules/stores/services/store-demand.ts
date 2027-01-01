import { formatDay } from "@openrift/shared/format-date";
import type {
  StoreDemandOfferersResponse,
  StoreDemandResponse,
} from "@openrift/shared/types/api/store-demand";

import type { Repos } from "../../../deps.js";
import { countDemand, offeredPieces, offerersOf, wantedPieces } from "../lib/store-demand.js";
import type { DemandGroupRow } from "../repositories/store-groups.js";

interface DemandGroups {
  open: DemandGroupRow[];
  upcoming: StoreDemandResponse["upcoming"];
}

async function demandGroups(repos: Repos, storeId: string, now: Date): Promise<DemandGroups> {
  const groups = await repos.storeGroups.listForDemand(storeId);
  const today = formatDay(now);
  return {
    open: groups.filter(({ demandFrom }) => demandFrom !== null && demandFrom <= today),
    upcoming: groups.flatMap(({ name, demandFrom }) =>
      demandFrom !== null && demandFrom > today ? [{ name, from: demandFrom }] : [],
    ),
  };
}

export async function loadStoreDemand(
  repos: Repos,
  store: { id: string; name: string },
  isIncluded: boolean,
  now: Date = new Date(),
): Promise<StoreDemandResponse> {
  const { open, upcoming } = await demandGroups(repos, store.id, now);
  const base = { storeName: store.name, isIncluded, groupCount: open.length, upcoming };
  if (!isIncluded || open.length === 0) {
    return { ...base, wanted: [], offered: [] };
  }
  const groupIds = open.map((group) => group.id);
  const wanted = await repos.friendGroupMatches.wantedInGroups(groupIds);
  const { supply } = await repos.friendGroupMatches.offeredInGroups(groupIds);
  return {
    ...base,
    wanted: countDemand(wantedPieces(wanted), now),
    offered: countDemand(offeredPieces(supply), now),
  };
}

export async function loadOfferers(
  repos: Repos,
  storeId: string,
  cardId: string,
  now: Date = new Date(),
): Promise<StoreDemandOfferersResponse> {
  const { open } = await demandGroups(repos, storeId, now);
  const offered = await repos.friendGroupMatches.offeredInGroups(open.map((group) => group.id));
  return { items: offerersOf(cardId, offered) };
}

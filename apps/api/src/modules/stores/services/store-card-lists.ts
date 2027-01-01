import type {
  StoreCardListsResponse,
  StoreListVisibility,
  StoreOnLists,
} from "@openrift/shared/types/api/store-cards";

import type { Repos } from "../../../deps.js";
import type { ListEntryRow } from "../../lists/repositories/lists-shared.js";
import { loadStorePro } from "../lib/store-pro.js";
import type { BuyingRow, SellingRow } from "../repositories/store-accounts.js";
import type { StorePageRow } from "../repositories/store-pages.js";
import type {
  SaleLine,
  ViewerOfferRow,
  ViewerSaleRequestRow,
} from "../repositories/store-requests.js";

interface Matches {
  cardIds: ReadonlySet<string>;
  printingIds: ReadonlySet<string>;
}

const NO_MATCHES: Matches = { cardIds: new Set(), printingIds: new Set() };

export type CardIdsOf = (printingId: string) => readonly string[];

export async function cardIdsOf(repos: Repos, printingIds: readonly string[]): Promise<CardIdsOf> {
  const rows = await repos.lists.printingCardIds([...new Set(printingIds)]);
  const byId = new Map(rows.map((row) => [row.id, row.cardIds]));
  return (printingId) => byId.get(printingId) ?? [];
}

/** The viewer's own lists of one kind, rules included, whether they are shared or not. */
export async function loadViewerEntries(repos: Repos, userId: string, intent: "wish" | "trade") {
  const lists = await repos.lists.listForUser(userId, intent);
  const entries: ListEntryRow[] = [];
  // One at a time: a player can have dozens of lists, and this runs on a page view.
  for (const list of lists) {
    entries.push(...(await repos.lists.entriesWithDetails(list.id, list.kind, userId)));
  }
  return entries;
}

async function wishedBy(repos: Repos, userId: string): Promise<Matches> {
  const entries = await loadViewerEntries(repos, userId, "wish");
  return {
    cardIds: new Set(entries.flatMap((entry) => (entry.kind === "card" ? [entry.cardId] : []))),
    printingIds: new Set(
      entries.flatMap((entry) => (entry.kind === "printing" ? [entry.printingId] : [])),
    ),
  };
}

async function offeredBy(repos: Repos, userId: string): Promise<Matches> {
  const entries = await loadViewerEntries(repos, userId, "trade");
  const printingIds = entries.flatMap((entry) =>
    entry.kind === "copy" && !entry.reserved && !entry.onLoan ? [entry.printingId] : [],
  );
  const cardIds = await cardIdsOf(repos, printingIds);
  return {
    cardIds: new Set(printingIds.flatMap((id) => cardIds(id))),
    printingIds: new Set(printingIds),
  };
}

export interface ViewerLists {
  wished: () => Promise<Matches>;
  offered: () => Promise<Matches>;
}

/** Reads each kind of the viewer's lists once, however many stores are compared with them. */
export function viewerListsOf(repos: Repos, userId: string): ViewerLists {
  let wished: Promise<Matches> | undefined;
  let offered: Promise<Matches> | undefined;
  return {
    wished: () => (wished ??= wishedBy(repos, userId)),
    offered: () => (offered ??= offeredBy(repos, userId)),
  };
}

function viewerRequest(trade: { status: "pending" | "reserved"; quantity: number } | undefined) {
  return trade === undefined ? null : { status: trade.status, quantity: trade.quantity };
}

function shownSelling(
  rows: readonly SellingRow[],
  requests: readonly ViewerSaleRequestRow[],
  wished: Matches,
  cardIds: CardIdsOf,
) {
  const sameLine = (a: SaleLine, b: SaleLine) =>
    a.printingId === b.printingId && a.condition === b.condition && a.priceCents === b.priceCents;
  // The viewer keeps seeing a card they asked for after its last copy is reserved for them.
  const lines: { line: SaleLine; quantity: number }[] = [
    ...rows.map((row) => ({ line: row, quantity: row.copyIds.length })),
    ...requests
      .filter((request) => !rows.some((row) => sameLine(row, request)))
      .map((request) => ({ line: request, quantity: 0 })),
  ];
  return lines.map(({ line, quantity }) => {
    const request = requests.find((candidate) => sameLine(candidate, line));
    return {
      printingId: line.printingId,
      condition: line.condition,
      priceCents: line.priceCents,
      quantity,
      request: viewerRequest(request),
      isMatch:
        wished.printingIds.has(line.printingId) ||
        cardIds(line.printingId).some((id) => wished.cardIds.has(id)),
    };
  });
}

function shownBuying(
  rows: readonly BuyingRow[],
  offered: Matches,
  shared: ReadonlyMap<string, readonly string[]>,
  offers: readonly ViewerOfferRow[],
  cardIds: CardIdsOf,
) {
  const offerable = [...shared].map(([printingId, copyIds]) => ({
    printingId,
    quantity: copyIds.length,
  }));
  return rows.map(({ id, cardId, printingId, quantity, priceCents }) => ({
    cardId,
    printingId,
    quantity,
    priceCents,
    request: viewerRequest(offers.find((offer) => offer.entryId === id)),
    isMatch:
      printingId === null ? offered.cardIds.has(cardId) : offered.printingIds.has(printingId),
    offerable: offerable.filter((copies) =>
      printingId === null
        ? cardIds(copies.printingId).includes(cardId)
        : copies.printingId === printingId,
    ),
  }));
}

/** The lists of the store that this viewer may see, each with what matches the viewer's own lists. */
export async function loadStoreCardLists(
  repos: Repos,
  store: Pick<StorePageRow, "id" | "name">,
  viewerId: string | null,
  viewerLists = viewerId === null ? null : viewerListsOf(repos, viewerId),
): Promise<StoreCardListsResponse> {
  const { storeAccounts } = repos;
  const account = await storeAccounts.get(store.id);
  if (account === undefined) {
    return {
      storeName: store.name,
      currency: "EUR",
      requestGroup: null,
      accountUserId: null,
      selling: null,
      buying: null,
    };
  }
  const memberGroups =
    viewerId === null ? [] : await repos.storeRequests.memberGroups(store.id, viewerId);
  const [group] = memberGroups;
  const isMember = group !== undefined;
  const isShown = (visibility: StoreListVisibility) =>
    visibility === "public" || (visibility === "groups" && isMember);

  const [currency, selling, buying] = await Promise.all([
    storeAccounts.currencyOf(account),
    isShown(account.sellingVisibility) ? storeAccounts.selling(account, "unreserved") : null,
    isShown(account.buyingVisibility) ? storeAccounts.buying(account) : null,
  ]);
  const requests =
    viewerId !== null && group !== undefined && selling !== null
      ? await repos.storeRequests.saleRequestsOf(account.userId, viewerId)
      : [];
  const offers =
    viewerId !== null && group !== undefined && buying !== null
      ? await repos.storeRequests.offersOf(account.userId, viewerId)
      : [];
  const shared = new Map<string, string[]>();
  if (viewerId !== null && buying?.length) {
    for (const memberGroup of memberGroups) {
      const supply = await repos.friendGroupMatches.giverSupplyByPrinting({
        groupId: memberGroup.id,
        giverUserId: viewerId,
      });
      for (const [printingId, copyIds] of supply) {
        if (copyIds.length > (shared.get(printingId)?.length ?? 0)) {
          shared.set(printingId, copyIds);
        }
      }
    }
  }
  const [wished, offered, cardIds] = await Promise.all([
    viewerLists !== null && selling?.length ? viewerLists.wished() : NO_MATCHES,
    viewerLists !== null && buying?.length ? viewerLists.offered() : NO_MATCHES,
    cardIdsOf(
      repos,
      viewerId === null
        ? []
        : [
            ...(selling ?? []).map((row) => row.printingId),
            ...requests.map((request) => request.printingId),
            ...shared.keys(),
          ],
    ),
  ]);
  return {
    storeName: store.name,
    currency: currency === "USD" ? "USD" : "EUR",
    requestGroup: group === undefined ? null : { slug: group.slug, name: group.name },
    accountUserId: group === undefined ? null : account.userId,
    selling: selling && shownSelling(selling, requests, wished, cardIds),
    buying: buying && shownBuying(buying, offered, shared, offers, cardIds),
  };
}

export async function loadStoresOnLists(repos: Repos, viewerId: string): Promise<StoreOnLists[]> {
  const stores = await repos.storeRequests.shownOnListsOf(viewerId);
  const viewerLists = viewerListsOf(repos, viewerId);
  const shown: StoreOnLists[] = [];
  for (const store of stores) {
    const pro = await loadStorePro(repos, store);
    if (pro.status === "free") {
      continue;
    }
    const lists = await loadStoreCardLists(repos, store, viewerId, viewerLists);
    const selling = (lists.selling ?? []).filter((line) => line.isMatch && line.quantity > 0);
    const buying = (lists.buying ?? []).filter((line) => line.isMatch);
    if (lists.requestGroup === null || lists.accountUserId === null) {
      continue;
    }
    if (selling.length > 0 || buying.length > 0) {
      shown.push({
        slug: store.slug,
        name: store.name,
        currency: lists.currency,
        groupName: lists.requestGroup.name,
        accountUserId: lists.accountUserId,
        selling,
        buying,
      });
    }
  }
  return shown;
}

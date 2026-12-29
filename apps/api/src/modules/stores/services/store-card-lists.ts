import type {
  StoreCardListsResponse,
  StoreListVisibility,
} from "@openrift/shared/types/api/store-cards";

import type { Repos } from "../../../deps.js";
import type { ListEntryRow } from "../../lists/repositories/lists-shared.js";
import type { BuyingRow, SellingRow } from "../repositories/store-accounts.js";
import type { StorePageRow } from "../repositories/store-pages.js";

interface Matches {
  cardIds: ReadonlySet<string>;
  printingIds: ReadonlySet<string>;
}

const NO_MATCHES: Matches = { cardIds: new Set(), printingIds: new Set() };

type CardIdsOf = (printingId: string) => readonly string[];

async function cardIdsOf(repos: Repos, printingIds: readonly string[]): Promise<CardIdsOf> {
  const rows = await repos.lists.printingCardIds([...new Set(printingIds)]);
  const byId = new Map(rows.map((row) => [row.id, row.cardIds]));
  return (printingId) => byId.get(printingId) ?? [];
}

/** The viewer's own lists of one kind, rules included, whether they are shared or not. */
async function loadViewerEntries(repos: Repos, userId: string, intent: "wish" | "trade") {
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

function shownSelling(rows: readonly SellingRow[], wished: Matches, cardIds: CardIdsOf) {
  return rows.map(({ printingId, condition, priceCents, copyIds }) => ({
    printingId,
    condition,
    priceCents,
    quantity: copyIds.length,
    isMatch:
      wished.printingIds.has(printingId) ||
      cardIds(printingId).some((id) => wished.cardIds.has(id)),
  }));
}

function shownBuying(rows: readonly BuyingRow[], offered: Matches) {
  return rows.map(({ cardId, printingId, quantity, priceCents }) => ({
    cardId,
    printingId,
    quantity,
    priceCents,
    isMatch:
      printingId === null ? offered.cardIds.has(cardId) : offered.printingIds.has(printingId),
  }));
}

/** The lists of the store that this viewer may see, each with what matches the viewer's own lists. */
export async function loadStoreCardLists(
  repos: Repos,
  store: Pick<StorePageRow, "id" | "name">,
  viewerId: string | null,
): Promise<StoreCardListsResponse> {
  const { storeAccounts } = repos;
  const account = await storeAccounts.get(store.id);
  if (account === undefined) {
    return { storeName: store.name, currency: "EUR", selling: null, buying: null };
  }
  const isMember = viewerId !== null && (await storeAccounts.isGroupMember(store.id, viewerId));
  const isShown = (visibility: StoreListVisibility) =>
    visibility === "public" || (visibility === "groups" && isMember);

  const [currency, selling, buying] = await Promise.all([
    storeAccounts.currencyOf(account),
    isShown(account.sellingVisibility) ? storeAccounts.selling(account) : null,
    isShown(account.buyingVisibility) ? storeAccounts.buying(account) : null,
  ]);
  const [wished, offered, cardIds] = await Promise.all([
    viewerId !== null && selling?.length ? wishedBy(repos, viewerId) : NO_MATCHES,
    viewerId !== null && buying?.length ? offeredBy(repos, viewerId) : NO_MATCHES,
    cardIdsOf(repos, viewerId === null ? [] : (selling ?? []).map((row) => row.printingId)),
  ]);
  return {
    storeName: store.name,
    currency: currency === "USD" ? "USD" : "EUR",
    selling: selling && shownSelling(selling, wished, cardIds),
    buying: buying && shownBuying(buying, offered),
  };
}

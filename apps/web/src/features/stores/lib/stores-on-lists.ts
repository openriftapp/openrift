import type { ListEntryDetailResponse, ListIntent } from "@openrift/shared/types/api/list";
import type { StoreOnLists } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";

export interface StoreSaleHit {
  store: StoreOnLists;
  line: StoreOnLists["selling"][number];
}

export interface StoreBuyHit {
  store: StoreOnLists;
  line: StoreOnLists["buying"][number];
}

export interface StoreListIndex {
  sellingByPrinting: ReadonlyMap<string, StoreSaleHit[]>;
  sellingByCard: ReadonlyMap<string, StoreSaleHit[]>;
  buyingByPrinting: ReadonlyMap<string, StoreBuyHit[]>;
  buyingByCard: ReadonlyMap<string, StoreBuyHit[]>;
  cardIdsOf: (printingId: string) => readonly string[];
}

export type EntryStoreHits =
  | { mode: "request"; hits: StoreSaleHit[] }
  | { mode: "offer"; printingId: string; hits: StoreBuyHit[] };

function push<T>(map: Map<string, T[]>, key: string, value: T) {
  const existing = map.get(key);
  if (existing) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

/** Printings missing from the catalog match by exact version only. */
export function buildStoreListIndex(
  stores: readonly StoreOnLists[],
  sidesByPrinting: ReadonlyMap<string, readonly Printing[]>,
): StoreListIndex {
  const cardIdsOf = (printingId: string) => [
    ...new Set((sidesByPrinting.get(printingId) ?? []).map((side) => side.cardId)),
  ];
  const sellingByPrinting = new Map<string, StoreSaleHit[]>();
  const sellingByCard = new Map<string, StoreSaleHit[]>();
  const buyingByPrinting = new Map<string, StoreBuyHit[]>();
  const buyingByCard = new Map<string, StoreBuyHit[]>();
  for (const store of stores) {
    for (const line of store.selling) {
      push(sellingByPrinting, line.printingId, { store, line });
      for (const cardId of cardIdsOf(line.printingId)) {
        push(sellingByCard, cardId, { store, line });
      }
    }
    for (const line of store.buying) {
      if (line.printingId === null) {
        push(buyingByCard, line.cardId, { store, line });
      } else {
        push(buyingByPrinting, line.printingId, { store, line });
      }
    }
  }
  return { sellingByPrinting, sellingByCard, buyingByPrinting, buyingByCard, cardIdsOf };
}

export function listEntryStoreHits(
  entry: ListEntryDetailResponse,
  intent: ListIntent,
  index: StoreListIndex,
): EntryStoreHits | null {
  if (intent === "wish" && entry.kind !== "copy") {
    const hits =
      entry.kind === "card"
        ? index.sellingByCard.get(entry.cardId)
        : index.sellingByPrinting.get(entry.printingId);
    return hits ? { mode: "request", hits } : null;
  }
  if (intent === "trade" && entry.kind === "copy" && !entry.reserved && !entry.onLoan) {
    const hits = [
      ...(index.buyingByPrinting.get(entry.printingId) ?? []),
      ...index.cardIdsOf(entry.printingId).flatMap((id) => index.buyingByCard.get(id) ?? []),
    ];
    return hits.length > 0 ? { mode: "offer", printingId: entry.printingId, hits } : null;
  }
  return null;
}

export function storesOfHits(hits: readonly { store: StoreOnLists }[]): StoreOnLists[] {
  return [...new Set(hits.map((hit) => hit.store))];
}

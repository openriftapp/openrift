import { slugifyName } from "@openrift/shared/strings";
import type { StoreSource } from "@openrift/shared/types/api/admin-store";

import { countryFromAddress } from "../../../lib/address-country.js";
import { latitude, longitude } from "../../../lib/json-coerce.js";
import type { NewStore, StoreFacts, StoreRow } from "../repositories/stores.js";
import { distinctionKey } from "../repositories/stores.js";
import type { RecordPair, StoreRecord } from "./store-match.js";
import { foldText } from "./store-names.js";

/** The platform stores use today comes first. */
const SOURCE_ORDER: Record<StoreSource, number> = { playriftbound: 0, uvsgames: 1, playloltcg: 2 };

export interface RecordGroups {
  groups: StoreRecord[][];
  /** Matches left out: an admin told the stores apart, or they hold different records of one platform. */
  conflicts: number;
}

/**
 * The records of each store. Records that already share a store stay together.
 * A match never brings two records of one platform together unless they are a
 * double registration: on one platform, two records are two stores.
 */
export function groupRecords(
  records: readonly StoreRecord[],
  pairs: readonly RecordPair[],
  distinctions: ReadonlySet<string>,
): RecordGroups {
  const groupOf = new Map<StoreRecord, StoreRecord[]>(records.map((record) => [record, [record]]));
  const join = (into: StoreRecord[], from: StoreRecord[]) => {
    into.push(...from);
    for (const record of from) {
      groupOf.set(record, into);
    }
  };
  for (const [storeId, [first, ...others]] of Map.groupBy(records, (record) => record.storeId)) {
    const group = first === undefined ? undefined : groupOf.get(first);
    if (storeId !== null && group !== undefined) {
      join(group, others);
    }
  }

  const isWithin = ([a, b]: RecordPair) => a.source === b.source;
  const twins = new Map<StoreRecord, Set<StoreRecord>>();
  for (const [a, b] of pairs.filter((pair) => isWithin(pair))) {
    twins.set(a, (twins.get(a) ?? new Set()).add(b));
    twins.set(b, (twins.get(b) ?? new Set()).add(a));
  }
  const isToldApart = (a: StoreRecord, b: StoreRecord) =>
    a.storeId !== null &&
    b.storeId !== null &&
    distinctions.has(distinctionKey(a.storeId, b.storeId));
  const fitTogether = (left: readonly StoreRecord[], right: readonly StoreRecord[]) =>
    left.every((a) =>
      right.every(
        (b) => !isToldApart(a, b) && (a.source !== b.source || twins.get(a)?.has(b) === true),
      ),
    );

  let conflicts = 0;
  const twinsFirst = pairs.toSorted((a, b) => Number(isWithin(b)) - Number(isWithin(a)));
  for (const [a, b] of twinsFirst) {
    const [left, right] = [groupOf.get(a), groupOf.get(b)];
    if (left === undefined || right === undefined || left === right) {
      continue;
    }
    if (fitTogether(left, right)) {
      join(left, right);
    } else {
      conflicts++;
    }
  }
  return { groups: [...new Set(groupOf.values())], conflicts };
}

/** Ids are uuidv7 or counting numbers, so of one platform's ids the longer, then the later one is newer. */
function newestFirst(a: string, b: string): number {
  return b.length - a.length || (a < b ? 1 : -1);
}

/** The preferred record gives the name; the place comes whole from one record, never mixed. */
export function storeFacts(records: readonly StoreRecord[]): StoreFacts {
  const ordered = records.toSorted(
    (a, b) =>
      SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source] || newestFirst(a.sourceId, b.sourceId),
  );
  const [preferred] = ordered;
  if (preferred === undefined) {
    throw new Error("A store needs at least one record");
  }
  const located = ordered.find((record) => record.address !== null) ?? preferred;
  return {
    name: preferred.name,
    address: located.address,
    city: located.city,
    country: countryFromAddress(located.address) ?? located.country,
    latitude: latitude(located.latitude),
    longitude: longitude(located.longitude),
    website: ordered.find((record) => record.website !== null)?.website ?? null,
  };
}

/** Two parts and a number stay within the 100 characters of `chk_stores_slug`. */
const MAX_SLUG_PART = 45;

function slugPart(value: string): string {
  return slugifyName(foldText(value)).slice(0, MAX_SLUG_PART).replace(/-$/u, "");
}

/** The name, then the name with the town, then a number: "game-corner-christchurch-2". */
export function storeSlug(facts: StoreFacts, taken: ReadonlySet<string>): string {
  const name = slugPart(facts.name);
  const city = slugPart(facts.city ?? "");
  const base = name.length >= 3 ? name : "store";
  const long = city === "" || base.endsWith(city) ? base : `${base}-${city}`;
  for (const candidate of name.length >= 3 ? [base, long] : [long]) {
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  let number = 2;
  while (taken.has(`${long}-${number}`)) {
    number++;
  }
  return `${long}-${number}`;
}

export interface StorePlan {
  creates: { store: NewStore; records: StoreRecord[] }[];
  assigns: { storeId: string; records: StoreRecord[] }[];
  merges: { intoId: string; mergedIds: string[] }[];
  updates: { id: string; facts: StoreFacts }[];
}

function sameFacts(a: StoreFacts, b: StoreFacts): boolean {
  return (Object.keys(b) as (keyof StoreFacts)[]).every((key) => a[key] === b[key]);
}

/** Two stores with an owner each stay apart, and nothing new joins either of them by itself. */
function splitOwned(
  group: readonly StoreRecord[],
  isOwned: (storeId: string) => boolean,
): StoreRecord[][] {
  const byStore = Map.groupBy(group, (record) => record.storeId);
  const owned = [...byStore.keys()].filter((id) => id !== null && isOwned(id));
  if (owned.length < 2) {
    return [[...group]];
  }
  const { true: placed = [], false: added = [] } = Object.groupBy(
    [...byStore],
    ([storeId]) => `${storeId !== null}` as const,
  );
  return [
    ...placed.map(([, records]) => records),
    ...added.flatMap(([, records]) => records.map((record) => [record])),
  ];
}

export async function planStores(
  groups: readonly StoreRecord[][],
  stores: readonly StoreRow[],
  redirectedSlugs: readonly string[],
  yieldNow: () => Promise<void>,
): Promise<StorePlan> {
  const storeById = new Map(stores.map((store) => [store.id, store]));
  const taken = new Set([...stores.map((store) => store.slug), ...redirectedSlugs]);
  const plan: StorePlan = { creates: [], assigns: [], merges: [], updates: [] };
  const isOwned = (id: string) => typeof storeById.get(id)?.orgId === "string";
  for (const records of groups.flatMap((group) => splitOwned(group, isOwned))) {
    await yieldNow();
    const facts = storeFacts(records);
    // The ids are uuidv7, so the smallest belongs to the oldest store. One with an owner stays.
    const [storeId, ...mergedIds] = [
      ...new Set(records.map((record) => record.storeId).filter((id) => id !== null)),
    ].toSorted((a, b) => Number(isOwned(b)) - Number(isOwned(a)) || (a < b ? -1 : 1));
    if (storeId === undefined) {
      const slug = storeSlug(facts, taken);
      taken.add(slug);
      plan.creates.push({ store: { ...facts, slug }, records });
      continue;
    }
    const unassigned = records.filter((record) => record.storeId === null);
    if (unassigned.length > 0) {
      plan.assigns.push({ storeId, records: unassigned });
    }
    if (mergedIds.length > 0) {
      plan.merges.push({ intoId: storeId, mergedIds });
    }
    const current = storeById.get(storeId);
    if (current !== undefined && !sameFacts(current, facts)) {
      plan.updates.push({ id: storeId, facts });
    }
  }
  return plan;
}

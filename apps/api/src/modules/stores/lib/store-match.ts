import type { StoreSourceRow } from "../repositories/stores.js";
import { distinctiveWords, nameKey, overlap, similarity, trigrams } from "./store-names.js";
import type { Closeness, Place } from "./store-places.js";
import { closeness, kmBetween, parseAddress } from "./store-places.js";

export type StoreRecord = StoreSourceRow;

interface PreparedRecord {
  record: StoreRecord;
  key: string;
  grams: ReadonlySet<string>;
  words: ReadonlySet<string>;
  place: Place;
  host: string | null;
}

/** Hosts many stores share, where the same host is no sign of the same store. */
const SHARED_HOSTS =
  /(?:^|\.)(?:facebook|instagram|linktr|discord|google|goo|x|twitter|tiktok|youtube|wa|whatsapp|tcgplayerpro|cardmarket|ebay|etsy)\.[a-z.]+$/u;

function websiteHost(website: string | null): string | null {
  const host = website === null ? undefined : URL.parse(website)?.hostname.replace(/^www\./u, "");
  return host === undefined || SHARED_HOSTS.test(host) ? null : host;
}

function prepare(record: StoreRecord): PreparedRecord {
  const key = nameKey(record.name);
  return {
    record,
    key,
    grams: trigrams(key),
    words: distinctiveWords(record.name),
    host: websiteHost(record.website),
    place: {
      address: record.address === null ? null : parseAddress(record.address, record.city),
      city: record.city,
      latitude: record.latitude,
      longitude: record.longitude,
    },
  };
}

const PLACE_SCORE: Record<Closeness, number> = {
  premises: 3,
  block: 2.5,
  town: 1.5,
  area: 1,
  unknown: 0,
  apart: -1,
};

const SAME_NAME = 3;
const SIMILAR_NAME = 2.2;
const RELATED_NAME = 1.4;

const MIN_CONTAINED_LENGTH = 5;

function sameContact(a: PreparedRecord, b: PreparedRecord): boolean {
  return (
    (a.host !== null && a.host === b.host) ||
    (a.record.email !== null && a.record.email.toLowerCase() === b.record.email?.toLowerCase())
  );
}

function nameScore(a: PreparedRecord, b: PreparedRecord): { score: number; similarity: number } {
  if (a.key === "" || b.key === "") {
    return { score: 0, similarity: 0 };
  }
  const alike = a.key === b.key ? 1 : similarity(a.grams, b.grams);
  if (alike >= 0.8) {
    return { score: SAME_NAME, similarity: alike };
  }
  const [short, long] = a.key.length <= b.key.length ? [a.key, b.key] : [b.key, a.key];
  if (
    alike >= 0.5 ||
    (short.length >= MIN_CONTAINED_LENGTH && long.includes(short)) ||
    sameContact(a, b)
  ) {
    return { score: SIMILAR_NAME, similarity: alike };
  }
  const related = alike >= 0.3 && overlap(a.words, b.words) > 0;
  return { score: related ? RELATED_NAME : 0, similarity: alike };
}

const MAX_SIMILAR_NAME_KM = 25;

/**
 * Null when the two are not the same store on this evidence. A similar name
 * counts only at the same spot: in the same town it is often another branch.
 */
function matchScore(a: PreparedRecord, b: PreparedRecord): number | null {
  const name = nameScore(a, b);
  if (name.score === 0) {
    return null;
  }
  const place = PLACE_SCORE[closeness(a.place, b.place)];
  const isMatch =
    name.score === SAME_NAME
      ? place >= PLACE_SCORE.area
      : place >= PLACE_SCORE.block && (kmBetween(a.place, b.place) ?? 0) <= MAX_SIMILAR_NAME_KM;
  return isMatch ? place + name.score + name.similarity / 2 : null;
}

/** One platform's double registration of a store: the same name on the same premises. */
function isDuplicate(a: PreparedRecord, b: PreparedRecord): boolean {
  return a.key === b.key && a.key !== "" && closeness(a.place, b.place) === "premises";
}

/** A trigram this common narrows nothing and would only add candidates to score. */
const MAX_GRAM_RECORDS = 1500;
const NAME_CANDIDATES = 40;
const GRID_PER_DEGREE = 10;

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list === undefined) {
    map.set(key, [value]);
  } else {
    list.push(value);
  }
}

interface CandidateIndex {
  byGram: Map<string, PreparedRecord[]>;
  byToken: Map<string, PreparedRecord[]>;
}

function cellOf(place: Place, dx = 0, dy = 0): string | null {
  if (place.latitude === null || place.longitude === null) {
    return null;
  }
  const row = Math.floor(place.latitude * GRID_PER_DEGREE) + dx;
  return `cell:${row}:${Math.floor(place.longitude * GRID_PER_DEGREE) + dy}`;
}

function postalTokens(place: Place): string[] {
  return [...(place.address?.postal ?? [])].map((code) => `post:${code}`);
}

function buildIndex(records: readonly PreparedRecord[]): CandidateIndex {
  const byGram = new Map<string, PreparedRecord[]>();
  const byToken = new Map<string, PreparedRecord[]>();
  for (const record of records) {
    for (const gram of record.grams) {
      push(byGram, gram, record);
    }
    const cell = cellOf(record.place);
    const tokens = new Set([
      `name:${record.key}`,
      ...postalTokens(record.place),
      ...(cell === null ? [] : [cell]),
    ]);
    for (const token of tokens) {
      push(byToken, token, record);
    }
  }
  return { byGram, byToken };
}

function candidatesFor(record: PreparedRecord, index: CandidateIndex): Set<PreparedRecord> {
  const shared = new Map<PreparedRecord, number>();
  for (const gram of record.grams) {
    const hits = index.byGram.get(gram) ?? [];
    if (hits.length < MAX_GRAM_RECORDS) {
      for (const hit of hits) {
        shared.set(hit, (shared.get(hit) ?? 0) + 1);
      }
    }
  }
  const byName = [...shared]
    .toSorted(([, x], [, y]) => y - x)
    .slice(0, NAME_CANDIDATES)
    .map(([hit]) => hit);
  const tokens = [`name:${record.key}`, ...postalTokens(record.place)];
  for (const dx of [-1, 0, 1]) {
    for (const dy of [-1, 0, 1]) {
      tokens.push(cellOf(record.place, dx, dy) ?? "");
    }
  }
  return new Set([...byName, ...tokens.flatMap((token) => index.byToken.get(token) ?? [])]);
}

/** How far ahead of the runner-up a match has to be to count as clear. */
const CLEAR_LEAD = 0.35;

interface Scored {
  other: PreparedRecord;
  score: number;
}

function clearBest(scored: readonly Scored[]): PreparedRecord | null {
  const [best, ...rest] = scored.toSorted((a, b) => b.score - a.score);
  if (best === undefined) {
    return null;
  }
  const hasRival = rest.some(
    (rival) => best.score - rival.score < CLEAR_LEAD && !isDuplicate(best.other, rival.other),
  );
  return hasRival ? null : best.other;
}

export type RecordPair = readonly [StoreRecord, StoreRecord];

function duplicatePairs(records: readonly PreparedRecord[]): RecordPair[] {
  return [...Map.groupBy(records, (record) => record.key).values()].flatMap((sameName) =>
    sameName.flatMap((a, position) =>
      sameName
        .slice(position + 1)
        .filter((b) => isDuplicate(a, b))
        .map((b) => [a.record, b.record] as const),
    ),
  );
}

/**
 * Pairs of records that are the same store: each is the other's single clear
 * match across the two platforms, or one platform's double registration.
 */
export async function matchStoreRecords(
  left: readonly StoreRecord[],
  right: readonly StoreRecord[],
  yieldNow: () => Promise<void>,
): Promise<RecordPair[]> {
  const from: PreparedRecord[] = [];
  const to: PreparedRecord[] = [];
  for (const [records, prepared] of [
    [left, from],
    [right, to],
  ] as const) {
    for (const record of records) {
      prepared.push(prepare(record));
      await yieldNow();
    }
  }
  const index = buildIndex(to);
  const forward = new Map<PreparedRecord, Scored[]>();
  const backward = new Map<PreparedRecord, Scored[]>();
  for (const record of from) {
    await yieldNow();
    for (const hit of candidatesFor(record, index)) {
      const score = matchScore(record, hit);
      if (score !== null) {
        push(forward, record, { other: hit, score });
        push(backward, hit, { other: record, score });
      }
    }
  }
  const pairs: RecordPair[] = [];
  for (const [record, scored] of forward) {
    const best = clearBest(scored);
    const back = best === null ? null : clearBest(backward.get(best) ?? []);
    if (best !== null && back !== null && (back === record || isDuplicate(back, record))) {
      pairs.push([record.record, best.record]);
    }
  }
  return [...pairs, ...duplicatePairs(from), ...duplicatePairs(to)];
}

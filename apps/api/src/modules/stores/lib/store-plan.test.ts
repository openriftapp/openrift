import { describe, expect, it } from "vitest";

import { distinctionKey } from "../repositories/stores.js";
import type { StoreRow } from "../repositories/stores.js";
import type { StoreRecord } from "./store-match.js";
import { groupRecords, planStores, storeFacts, storeSlug } from "./store-plan.js";

function record(sourceId: string, overrides: Partial<StoreRecord> = {}): StoreRecord {
  return {
    source: "playriftbound",
    sourceId,
    storeId: null,
    name: "Bandle Cards",
    address: "1 Yordle Lane, 30169 Hannover, Germany",
    city: "Hannover",
    country: null,
    latitude: 52.37,
    longitude: 9.73,
    website: null,
    email: null,
    ...overrides,
  };
}

const OLD_STORE = "01900000-0000-7000-8000-000000000001";
const NEW_STORE = "01a00000-0000-7000-8000-000000000001";

function storeRow(
  id: string,
  slug: string,
  records: StoreRecord[],
  orgId: string | null = null,
): StoreRow {
  return { id, slug, orgId, ...storeFacts(records) };
}

const NONE: ReadonlySet<string> = new Set();

describe("groupRecords", () => {
  it("never joins two stores an admin told apart", () => {
    const a = record("a", { storeId: OLD_STORE });
    const b = record("b", { source: "uvsgames", storeId: NEW_STORE });
    const distinct = new Set([distinctionKey(NEW_STORE, OLD_STORE)]);
    expect(groupRecords([a, b], [[b, a]], distinct)).toEqual({
      groups: [[a], [b]],
      conflicts: 1,
    });
  });

  it("joins matched records and leaves the rest alone", () => {
    const [a, b, c] = [record("a"), record("b", { source: "uvsgames" }), record("c")];
    expect(groupRecords([a, b, c], [[b, a]], NONE)).toEqual({
      groups: [[b, a], [c]],
      conflicts: 0,
    });
  });

  it("keeps the records of a store together when they no longer match", () => {
    const a = record("a", { storeId: OLD_STORE });
    const b = record("b", { source: "uvsgames", storeId: OLD_STORE, name: "Renamed" });
    expect(groupRecords([a, b], [], NONE)).toEqual({ groups: [[a, b]], conflicts: 0 });
  });

  it("keeps a better match that arrives later out of a store that already has one", () => {
    const linked = record("a", { storeId: OLD_STORE });
    const older = record("b", { source: "uvsgames", storeId: OLD_STORE });
    const later = record("c");
    expect(groupRecords([linked, older, later], [[older, later]], NONE)).toEqual({
      groups: [[linked, older], [later]],
      conflicts: 1,
    });
  });

  it("does not merge two stores that each have a record of one platform", () => {
    const linked = record("a", { storeId: OLD_STORE });
    const older = record("b", { source: "uvsgames", storeId: OLD_STORE });
    const own = record("c", { storeId: NEW_STORE });
    const { groups, conflicts } = groupRecords([linked, older, own], [[older, own]], NONE);
    expect(groups).toHaveLength(2);
    expect(conflicts).toBe(1);
  });

  it("takes in a double registration of a record the store already has", () => {
    const linked = record("a", { storeId: OLD_STORE });
    const older = record("b", { source: "uvsgames", storeId: OLD_STORE });
    const twin = record("c");
    const { groups, conflicts } = groupRecords(
      [linked, older, twin],
      [
        [older, twin],
        [linked, twin],
      ],
      NONE,
    );
    expect(groups).toHaveLength(1);
    expect(conflicts).toBe(0);
  });
});

describe("storeFacts", () => {
  it("prefers the current platform and takes the whole place from one record", () => {
    const facts = storeFacts([
      record("1", {
        source: "uvsgames",
        name: "BANDLE CARDS LLC",
        address: "Old Street 5, Zaun, 1000, US",
        website: "https://bandle.example/",
      }),
      record("x", { name: "Bandle Cards", address: null, city: null, latitude: null }),
    ]);
    expect(facts).toEqual({
      name: "Bandle Cards",
      address: "Old Street 5, Zaun, 1000, US",
      city: "Hannover",
      country: "US",
      latitude: 52.37,
      longitude: 9.73,
      website: "https://bandle.example/",
    });
  });

  it.each([
    [
      "playriftbound",
      "019fb060-8de9-7c7e-a0d4-035ab607fdf7",
      "01a02803-fdae-757c-b279-14a0465fa914",
    ],
    ["uvsgames", "9871", "10234"],
  ] as const)("takes the newest of several %s records", (source, older, newer) => {
    const facts = storeFacts([
      record(older, { source, name: "Old Name" }),
      record(newer, { source, name: "New Name" }),
    ]);
    expect(facts.name).toBe("New Name");
  });

  it("drops coordinates no place has", () => {
    const facts = storeFacts([record("1", { latitude: 116.4, longitude: 39.9 })]);
    expect(facts).toMatchObject({ latitude: null, longitude: 39.9 });
  });

  it("falls back to the platform's country when the address names none", () => {
    expect(storeFacts([record("1", { address: "Hauptstraße 1", country: "DE" })]).country).toBe(
      "DE",
    );
  });
});

describe("storeSlug", () => {
  const facts = storeFacts([record("1", { name: "Café Größe" })]);

  it("uses the name, then adds the town, then a number", () => {
    expect(storeSlug(facts, new Set())).toBe("cafe-grosse");
    expect(storeSlug(facts, new Set(["cafe-grosse"]))).toBe("cafe-grosse-hannover");
    expect(storeSlug(facts, new Set(["cafe-grosse", "cafe-grosse-hannover"]))).toBe(
      "cafe-grosse-hannover-2",
    );
  });

  it("stays within the column's limit for long names and towns", () => {
    const long = { ...facts, name: "Bandle ".repeat(28), city: "Piltover ".repeat(20) };
    const first = storeSlug(long, new Set());
    const second = storeSlug(long, new Set([first]));
    const third = storeSlug(long, new Set([first, second]));
    expect(new Set([first, second, third]).size).toBe(3);
    expect(Math.max(first.length, second.length, third.length)).toBeLessThanOrEqual(100);
  });

  it("falls back to the town for a name without Latin letters", () => {
    expect(storeSlug({ ...facts, name: "카드샵" }, new Set())).toBe("store-hannover");
    expect(storeSlug({ ...facts, name: "카드샵", city: "서울" }, new Set())).toBe("store");
  });
});

const noYield = () => Promise.resolve();

describe("planStores", () => {
  it("creates one store for a new group, with a slug nothing else uses or used", async () => {
    const records = [record("a"), record("b", { source: "uvsgames" })];
    const plan = await planStores([records], [], ["bandle-cards"], noYield);
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0]!.store.slug).toBe("bandle-cards-hannover");
    expect(plan.creates[0]!.records).toEqual(records);
  });

  it("adds a new record to the store its match already has", async () => {
    const known = record("a", { storeId: OLD_STORE });
    const added = record("b", { source: "uvsgames" });
    const plan = await planStores(
      [[known, added]],
      [storeRow(OLD_STORE, "bandle-cards", [known])],
      [],
      noYield,
    );
    expect(plan).toEqual({
      creates: [],
      assigns: [{ storeId: OLD_STORE, records: [added] }],
      merges: [],
      updates: [],
    });
  });

  it("merges into the store that has an owner, and never merges two of those", async () => {
    const a = record("a", { storeId: OLD_STORE });
    const b = record("b", { source: "uvsgames", storeId: NEW_STORE });
    const owned = storeRow(NEW_STORE, "bandle", [b], "org-1");
    const plan = await planStores(
      [[a, b]],
      [storeRow(OLD_STORE, "bandle-cards", [a]), owned],
      [],
      noYield,
    );
    expect(plan.merges).toEqual([{ intoId: NEW_STORE, mergedIds: [OLD_STORE] }]);

    const added = record("c", { source: "uvsgames" });
    const both = await planStores(
      [[a, { ...b, name: "Bandle Renamed" }, added]],
      [storeRow(OLD_STORE, "bandle-cards", [a], "org-2"), owned],
      [],
      noYield,
    );
    expect(both).toMatchObject({
      merges: [],
      assigns: [],
      creates: [{ records: [added] }],
      updates: [{ id: NEW_STORE, facts: { name: "Bandle Renamed" } }],
    });
  });

  it("merges two stores into the older one", async () => {
    const a = record("a", { storeId: NEW_STORE });
    const b = record("b", { source: "uvsgames", storeId: OLD_STORE });
    const plan = await planStores(
      [[a, b]],
      [storeRow(NEW_STORE, "bandle-cards", [a]), storeRow(OLD_STORE, "bandle", [a, b])],
      [],
      noYield,
    );
    expect(plan.merges).toEqual([{ intoId: OLD_STORE, mergedIds: [NEW_STORE] }]);
    expect(plan.updates).toEqual([]);
  });

  it("refreshes the facts of a store and keeps its slug", async () => {
    const before = record("a", { storeId: OLD_STORE });
    const after = { ...before, name: "Bandle City Cards" };
    const plan = await planStores(
      [[after]],
      [storeRow(OLD_STORE, "bandle-cards", [before])],
      [],
      noYield,
    );
    expect(plan.updates).toEqual([{ id: OLD_STORE, facts: storeFacts([after]) }]);
  });
});

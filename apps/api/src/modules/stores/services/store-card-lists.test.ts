import { describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import { loadStoreCardLists, loadStoresOnLists } from "./store-card-lists.js";

const STORE = { id: "store-1", name: "Hexgate" };
const LISTED = new Date("2026-12-29T10:00:00Z");
const selling = [
  { printingId: "p-jinx", condition: null, priceCents: 250, copyIds: ["c-1"], listedAt: LISTED },
  { printingId: "p-ahri", condition: null, priceCents: null, copyIds: ["c-2"], listedAt: LISTED },
];
const wanted = { quantity: 1, priceCents: null, listedAt: LISTED };
const buying = [
  { ...wanted, id: "e-1", cardId: "yasuo", printingId: null },
  { ...wanted, id: "e-2", cardId: "yasuo", printingId: "p-yasuo-2" },
];
const CARD_IDS: Record<string, string[]> = {
  "p-jinx": ["jinx"],
  "p-ahri": ["ahri", "ahri-back"],
  "p-yasuo-1": ["yasuo"],
};

type Visibility = "private" | "groups" | "public";

function makeRepos(options: {
  sellingVisibility?: Visibility;
  buyingVisibility?: Visibility;
  isMember?: boolean;
  entries?: object[];
  shared?: Record<string, string[]>;
  requests?: object[];
  shownStores?: object[];
  proStartsOn?: string;
}) {
  const { entries = [], isMember = true, shared = {} } = options;
  const listForUser = vi.fn((_userId: string, _intent: string) =>
    Promise.resolve([{ id: "list-1", kind: "card" }]),
  );
  const repos = {
    storeAccounts: {
      get: () =>
        Promise.resolve({
          userId: "store-account",
          sellingVisibility: options.sellingVisibility ?? "groups",
          buyingVisibility: options.buyingVisibility ?? "groups",
        }),
      currencyOf: () => Promise.resolve("EUR"),
      selling: () => Promise.resolve(selling),
      buying: () => Promise.resolve(buying),
    },
    siteSettings: { getValue: () => Promise.resolve(options.proStartsOn ?? null) },
    storeRequests: {
      shownOnListsOf: () => Promise.resolve(options.shownStores ?? []),
      saleRequestsOf: () => Promise.resolve(options.requests ?? []),
      offersOf: () => Promise.resolve([{ entryId: "e-2", status: "pending", quantity: 1 }]),
      memberGroups: () =>
        Promise.resolve(
          isMember ? [{ id: "g-1", slug: "hexgate-regulars", name: "Regulars" }] : [],
        ),
    },
    friendGroupMatches: {
      giverSupplyByPrinting: () => Promise.resolve(new Map(Object.entries(shared))),
    },
    lists: {
      listForUser,
      entriesWithDetails: () => Promise.resolve(entries),
      printingCardIds: (ids: string[]) =>
        Promise.resolve(ids.map((id) => ({ id, cardIds: CARD_IDS[id] ?? [] }))),
    },
  } as unknown as Repos;
  return { repos, listForUser };
}

describe("loadStoreCardLists", () => {
  it("hides a list from everyone, or from people outside the store's groups", async () => {
    const outside = makeRepos({ isMember: false, buyingVisibility: "public" });
    const seen = await loadStoreCardLists(outside.repos, STORE, "user-1");
    expect(seen.selling).toBeNull();
    expect(seen.buying).toHaveLength(2);

    const hidden = makeRepos({ sellingVisibility: "private" });
    expect(await loadStoreCardLists(hidden.repos, STORE, "user-1")).toMatchObject({
      selling: null,
    });
  });

  it("never looks up matches for someone signed out", async () => {
    const { repos, listForUser } = makeRepos({ sellingVisibility: "public" });
    const seen = await loadStoreCardLists(repos, STORE, null);
    expect(seen.selling?.map((row) => row.isMatch)).toEqual([false, false]);
    expect(listForUser).not.toHaveBeenCalled();
  });

  it("matches a wish by either side of a card, or by the exact version", async () => {
    const matches = async (...entries: object[]) => {
      const seen = await loadStoreCardLists(makeRepos({ entries }).repos, STORE, "user-1");
      return seen.selling?.map((row) => row.isMatch);
    };
    expect(await matches({ kind: "card", cardId: "ahri-back" })).toEqual([false, true]);
    expect(await matches({ kind: "printing", printingId: "p-jinx" })).toEqual([true, false]);
    expect(await matches({ kind: "printing", printingId: "p-jinx-alt" })).toEqual([false, false]);
  });

  it("matches an offered copy, but not one that is reserved or lent out", async () => {
    const copy = { kind: "copy", printingId: "p-yasuo-1", reserved: false, onLoan: false };
    const matches = async (entry: object) => {
      const seen = await loadStoreCardLists(makeRepos({ entries: [entry] }).repos, STORE, "u");
      return seen.buying?.map((row) => row.isMatch);
    };
    expect(await matches(copy)).toEqual([true, false]);
    expect(await matches({ ...copy, reserved: true })).toEqual([false, false]);
    expect(await matches({ ...copy, onLoan: true })).toEqual([false, false]);
  });

  it("names the group for requests and the store's account to members only", async () => {
    const member = await loadStoreCardLists(makeRepos({}).repos, STORE, "user-1");
    expect(member.requestGroup).toEqual({ slug: "hexgate-regulars", name: "Regulars" });
    expect(member.accountUserId).toBe("store-account");

    const outside = makeRepos({ isMember: false, sellingVisibility: "public" });
    expect(await loadStoreCardLists(outside.repos, STORE, "user-1")).toMatchObject({
      requestGroup: null,
      accountUserId: null,
    });
  });

  it("offers the copies on a shared tradelist that fit a line the store buys", async () => {
    const shared = { "p-yasuo-1": ["c-7", "c-8"], "p-yasuo-2": ["c-9"], "p-jinx": ["c-5"] };
    const seen = await loadStoreCardLists(makeRepos({ shared }).repos, STORE, "user-1");

    expect(seen.buying?.map((row) => row.request)).toEqual([
      null,
      { status: "pending", quantity: 1 },
    ]);
    expect(seen.buying?.map((row) => row.offerable)).toEqual([
      [{ printingId: "p-yasuo-1", quantity: 2 }],
      [{ printingId: "p-yasuo-2", quantity: 1 }],
    ]);
  });

  it("marks the line the viewer asked for, and keeps it once its last copy is reserved", async () => {
    const line = { condition: null, status: "pending", quantity: 1 };
    const requests = [
      { ...line, printingId: "p-jinx", priceCents: 250 },
      { ...line, printingId: "p-ekko", priceCents: 900, status: "reserved", quantity: 2 },
    ];
    const seen = await loadStoreCardLists(makeRepos({ requests }).repos, STORE, "user-1");

    expect(seen.selling?.map((row) => [row.printingId, row.quantity, row.request])).toEqual([
      ["p-jinx", 1, { status: "pending", quantity: 1 }],
      ["p-ahri", 1, null],
      ["p-ekko", 0, { status: "reserved", quantity: 2 }],
    ]);
  });
});

describe("loadStoresOnLists", () => {
  const shop = { ...STORE, slug: "hexgate", managedSince: null, proPaidUntil: null };
  const wish = { kind: "printing", printingId: "p-jinx" };

  it("keeps only the lines that are on the viewer's own lists", async () => {
    const { repos } = makeRepos({ shownStores: [shop], entries: [wish] });

    expect(await loadStoresOnLists(repos, "user-1")).toEqual([
      {
        slug: "hexgate",
        name: "Hexgate",
        currency: "EUR",
        groupName: "Regulars",
        accountUserId: "store-account",
        selling: [expect.objectContaining({ printingId: "p-jinx", quantity: 1, priceCents: 250 })],
        buying: [],
      },
    ]);
  });

  it("reads the viewer's lists once for several stores", async () => {
    const second = { ...shop, id: "store-2", slug: "zaun-cards", name: "Zaun Cards" };
    const { repos, listForUser } = makeRepos({ shownStores: [shop, second], entries: [wish] });

    expect(await loadStoresOnLists(repos, "user-1")).toHaveLength(2);
    expect(listForUser.mock.calls).toEqual([
      ["user-1", "wish"],
      ["user-1", "trade"],
    ]);
  });

  it("leaves out a store without Store Pro, a hidden list, a sold-out card and a store without a match", async () => {
    const lapsed = makeRepos({
      shownStores: [{ ...shop, managedSince: new Date("2020-01-01T00:00:00Z") }],
      entries: [wish],
      proStartsOn: "2020-01-01",
    });
    expect(await loadStoresOnLists(lapsed.repos, "user-1")).toEqual([]);

    const hidden = makeRepos({
      shownStores: [shop],
      entries: [wish],
      sellingVisibility: "private",
    });
    expect(await loadStoresOnLists(hidden.repos, "user-1")).toEqual([]);

    const requested = { printingId: "p-garen", condition: null, priceCents: 900 };
    const soldOut = makeRepos({
      shownStores: [shop],
      entries: [{ kind: "printing", printingId: "p-garen" }],
      requests: [{ ...requested, status: "reserved", quantity: 1 }],
    });
    expect(await loadStoresOnLists(soldOut.repos, "user-1")).toEqual([]);

    const unmatched = makeRepos({ shownStores: [shop] });
    expect(await loadStoresOnLists(unmatched.repos, "user-1")).toEqual([]);
  });
});

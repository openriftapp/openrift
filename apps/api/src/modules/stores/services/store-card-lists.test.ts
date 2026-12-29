import { describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import { loadStoreCardLists } from "./store-card-lists.js";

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
}) {
  const { entries = [], isMember = true } = options;
  const listForUser = vi.fn(() => Promise.resolve([{ id: "list-1", kind: "card" }]));
  const repos = {
    storeAccounts: {
      get: () =>
        Promise.resolve({
          sellingVisibility: options.sellingVisibility ?? "groups",
          buyingVisibility: options.buyingVisibility ?? "groups",
        }),
      isGroupMember: () => Promise.resolve(isMember),
      currencyOf: () => Promise.resolve("EUR"),
      selling: () => Promise.resolve(selling),
      buying: () => Promise.resolve(buying),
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
});

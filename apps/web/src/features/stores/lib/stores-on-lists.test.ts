import type { ListEntryDetailResponse } from "@openrift/shared/types/api/list";
import type { StoreOnLists } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import { buildStoreListIndex, listEntryStoreHits, storesOfHits } from "./stores-on-lists";

const sale = { condition: "near-mint", priceCents: 250, quantity: 1, request: null, isMatch: true };
const want = { quantity: 1, priceCents: null, request: null, isMatch: true, offerable: [] };

function store(overrides: Partial<StoreOnLists>): StoreOnLists {
  return {
    slug: "hexgate",
    name: "Hexgate",
    currency: "EUR",
    groupName: "Regulars",
    accountUserId: "store-account",
    selling: [],
    buying: [],
    ...overrides,
  };
}

const sides = new Map<string, readonly Printing[]>([
  ["p-jinx", [{ cardId: "jinx" } as Printing]],
  ["p-jinx-alt", [{ cardId: "jinx" } as Printing]],
  ["p-ahri", [{ cardId: "ahri" } as Printing, { cardId: "ahri-back" } as Printing]],
]);

function entry(fields: object): ListEntryDetailResponse {
  return fields as ListEntryDetailResponse;
}

describe("listEntryStoreHits", () => {
  const hexgate = store({
    selling: [
      { ...sale, printingId: "p-jinx" },
      { ...sale, printingId: "p-jinx-alt", condition: "excellent" },
      { ...sale, printingId: "p-ahri" },
    ],
    buying: [
      { ...want, cardId: "jinx", printingId: null },
      { ...want, cardId: "ahri", printingId: "p-ahri" },
    ],
  });
  const index = buildStoreListIndex([hexgate], sides);

  it("matches a wished card by any version the store sells, and a wished version by itself", () => {
    const anyVersion = listEntryStoreHits(entry({ kind: "card", cardId: "jinx" }), "wish", index);
    expect(anyVersion?.hits.map((hit) => hit.line)).toEqual(hexgate.selling.slice(0, 2));

    const backSide = listEntryStoreHits(
      entry({ kind: "card", cardId: "ahri-back" }),
      "wish",
      index,
    );
    expect(backSide?.hits).toHaveLength(1);

    const exact = listEntryStoreHits(
      entry({ kind: "printing", printingId: "p-jinx-alt" }),
      "wish",
      index,
    );
    expect(exact).toMatchObject({ mode: "request", hits: [{ line: { condition: "excellent" } }] });
  });

  it("matches a free copy on a tradelist by the version or the card the store buys", () => {
    const copy = { kind: "copy", printingId: "p-jinx-alt", reserved: false, onLoan: false };
    expect(listEntryStoreHits(entry(copy), "trade", index)).toMatchObject({
      mode: "offer",
      printingId: "p-jinx-alt",
      hits: [{ line: { cardId: "jinx", printingId: null } }],
    });
    expect(listEntryStoreHits(entry({ ...copy, reserved: true }), "trade", index)).toBeNull();
    expect(listEntryStoreHits(entry({ ...copy, onLoan: true }), "trade", index)).toBeNull();
  });

  it("keeps what a store sells off tradelists and what it buys off wishlists", () => {
    const copy = { kind: "copy", printingId: "p-ahri", reserved: false, onLoan: false };
    expect(listEntryStoreHits(entry(copy), "trade", index)?.hits).toHaveLength(1);
    expect(listEntryStoreHits(entry({ kind: "card", cardId: "yasuo" }), "wish", index)).toBeNull();
    expect(
      listEntryStoreHits(entry({ kind: "card", cardId: "jinx" }), "organize", index),
    ).toBeNull();
  });
});

describe("storesOfHits", () => {
  it("names each store once", () => {
    const zaun = store({ slug: "zaun-cards", name: "Zaun Cards" });
    const hexgate = store({});
    expect(storesOfHits([{ store: hexgate }, { store: zaun }, { store: hexgate }])).toEqual([
      hexgate,
      zaun,
    ]);
  });
});

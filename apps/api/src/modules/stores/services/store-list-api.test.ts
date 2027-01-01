import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import type { VersionRow } from "../repositories/store-list-sync.js";

const importSelling = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ added: 1, changed: 0, removed: 0, held: 2 })),
);
const importBuying = vi.hoisted(() =>
  vi.fn(async (..._args: unknown[]) => ({ added: 1, changed: 0, removed: 0 })),
);
vi.mock("./store-cards.js", () => ({ importSelling, importBuying }));

const { readStoreLists, syncBuying, syncSelling } = await import("./store-list-api.js");

const version = (printingId: string, overrides: Partial<VersionRow> = {}): VersionRow => ({
  printingId,
  cardId: "jinx",
  shortCode: "OGN-001",
  finish: "normal",
  language: "EN",
  artVariant: "normal",
  markerSlugs: [],
  isSigned: false,
  size: "standard",
  ...overrides,
});

const CATALOGUE = [
  version("p-normal"),
  version("p-foil", { finish: "foil" }),
  version("p-promo", { finish: "foil", markerSlugs: ["promo"] }),
  version("p-signed", { isSigned: true }),
  version("p-alt", { artVariant: "altart" }),
  version("p-fr", { language: "FR" }),
  version("p-twin-a", { shortCode: "OGN-271", cardId: "rune" }),
  version("p-twin-b", { shortCode: "OGN-271", cardId: "rune" }),
  version("p-only-alt", { shortCode: "OGN-007A", cardId: "lux", artVariant: "altart" }),
  version("p-only-signed", { shortCode: "OGN-299", cardId: "ahri", isSigned: true }),
  version("p-standard", { shortCode: "OGN-279", cardId: "garen" }),
  version("p-oversized", { shortCode: "OGN-279", cardId: "garen", size: "oversized" }),
  version("p-reprint", { shortCode: "SFD-009", cardId: "vi" }),
  version("p-other-card", { shortCode: "SFD-009", cardId: "ekko" }),
];

const account = { storeId: "store-1", userId: "account-1" } as StoreAccount;
const transact = vi.fn() as unknown as Transact;

function makeRepos(overrides: Record<string, unknown> = {}) {
  return {
    storeListSync: {
      versionsById: async (ids: string[]) =>
        CATALOGUE.filter((row) => ids.includes(row.printingId)),
      versionsByCode: async (codes: string[]) =>
        CATALOGUE.filter((row) => codes.includes(row.shortCode)),
      codeOfCards: async () => new Map([["yasuo", "OGN-050"]]),
      reservedCopyIds: async () => new Set(["c-2"]),
    },
    enums: { all: async () => ({ conditions: [{ slug: "near-mint" }, { slug: "good" }] }) },
    ...overrides,
  } as unknown as Repos;
}

const sell = (ref: object, overrides: object = {}) => ({
  finish: "normal",
  language: "EN",
  condition: "near-mint",
  priceCents: 150,
  quantity: 1,
  ...ref,
  ...overrides,
});

function sentPrintings(): string[] {
  const lines = importSelling.mock.calls[0]?.[3] as { printingId: string }[];
  return lines.map((line) => line.printingId);
}

beforeEach(() => {
  importSelling.mockClear();
  importBuying.mockClear();
});

describe("syncSelling", () => {
  it("finds a version by its printed code, whatever the case, and by its id", async () => {
    await syncSelling(
      { repos: makeRepos(), transact },
      account,
      [
        sell({ card: " ogn-001 ", finish: "Foil", language: "en" }),
        sell({ card: "OGN-001", finish: "foil", promo: ["Promo"] }),
        sell({ card: "OGN-001", artVariant: "altart" }),
        sell({ card: "OGN-001", language: "FR" }),
        sell({ id: "p-signed", finish: undefined, language: undefined }),
      ],
      "all",
    );
    expect(sentPrintings()).toEqual(["p-foil", "p-promo", "p-alt", "p-fr", "p-signed"]);
  });

  it("needs no art, signature or size where the other fields leave one usual version", async () => {
    await syncSelling(
      { repos: makeRepos(), transact },
      account,
      [
        sell({ card: "OGN-001" }),
        sell({ card: "OGN-007a" }),
        sell({ card: "OGN-299" }),
        sell({ card: "OGN-279" }),
        sell({ id: "P-NORMAL", finish: undefined, language: undefined }, { condition: " Good " }),
      ],
      "sent-lines",
    );
    expect(sentPrintings()).toEqual([
      "p-normal",
      "p-only-alt",
      "p-only-signed",
      "p-standard",
      "p-normal",
    ]);
    const lines = importSelling.mock.calls[0]?.[3] as { condition: string }[];
    expect(lines.at(-1)?.condition).toBe("good");
  });

  const unplaceable = [
    sell({ card: "OGN-001" }),
    sell({ card: "ZZZ-999" }),
    sell({ card: "OGN-271" }),
    sell({ card: "OGN-001" }, { condition: "shiny" }),
    sell({ id: "00000000-0000-7000-8000-000000000000" }),
    sell({ card: "OGN-001", promo: ["judge"] }),
  ];

  it("skips what a single-line change cannot place and applies the rest", async () => {
    const result = await syncSelling(
      { repos: makeRepos(), transact },
      account,
      unplaceable,
      "sent-lines",
    );
    expect(sentPrintings()).toEqual(["p-normal"]);
    expect(result).toEqual({
      added: 1,
      changed: 0,
      removed: 0,
      held: 2,
      skipped: [
        { line: 2, reason: "unknown-card" },
        { line: 3, reason: "several-versions" },
        { line: 4, reason: "unknown-condition" },
        { line: 5, reason: "unknown-card" },
        { line: 6, reason: "unknown-card" },
      ],
    });
  });

  it("refuses a whole replace when one line cannot be placed, and names the lines", async () => {
    const context = { repos: makeRepos(), transact };
    await expect(syncSelling(context, account, unplaceable, "all")).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("2 (unknown-card), 3 (several-versions)"),
    });
    const wanted = [{ card: "ZZZ-999", anyVersion: true, priceCents: null, quantity: 1 }];
    await expect(syncBuying(context, account, wanted, "all")).rejects.toMatchObject({
      status: 400,
    });
    expect(importSelling).not.toHaveBeenCalled();
    expect(importBuying).not.toHaveBeenCalled();
  });

  it("replaces the list or sets the sent lines, and always keeps requested copies", async () => {
    const context = { repos: makeRepos(), transact };
    await syncSelling(context, account, [], "all");
    await syncSelling(context, account, [sell({ card: "OGN-001" }, { quantity: 0 })], "sent-lines");

    expect(importSelling.mock.calls.map((call) => [call[2], call[3], call[6]])).toEqual([
      ["replace", [], { onlySentLines: false, keepsRequested: true }],
      [
        "replace",
        [expect.objectContaining({ printingId: "p-normal", quantity: 0 })],
        { onlySentLines: true, keepsRequested: true },
      ],
    ]);
  });
});

describe("syncBuying", () => {
  it("reads any version as the card and everything else as one version", async () => {
    const result = await syncBuying(
      { repos: makeRepos(), transact },
      account,
      [
        { card: "ogn-001", anyVersion: true, priceCents: 200, quantity: 4 },
        { card: "OGN-001", finish: "foil", language: "EN", priceCents: null, quantity: 1 },
        { card: "SFD-009", anyVersion: true, priceCents: null, quantity: 1 },
        { card: "ZZZ-999", anyVersion: true, priceCents: null, quantity: 1 },
        { id: "p-fr", anyVersion: true, priceCents: null, quantity: 2 },
      ],
      "sent-lines",
    );
    expect(importBuying.mock.calls[0]?.[3]).toEqual([
      { target: { kind: "card", cardId: "jinx" }, priceCents: 200, quantity: 4 },
      { target: { kind: "printing", printingId: "p-foil" }, priceCents: null, quantity: 1 },
      { target: { kind: "card", cardId: "jinx" }, priceCents: null, quantity: 2 },
    ]);
    expect(importBuying.mock.calls[0]?.[5]).toEqual({ onlySentLines: true });
    expect(result.skipped).toEqual([
      { line: 3, reason: "several-versions" },
      { line: 4, reason: "unknown-card" },
    ]);
    expect(result.held).toBe(0);
  });
});

describe("readStoreLists", () => {
  it("gives the store its own lines back, named the way it sends them", async () => {
    const repos = makeRepos({
      storeAccounts: {
        currencyOf: async () => "USD",
        selling: async () => [
          {
            printingId: "p-promo",
            condition: "good",
            priceCents: 400,
            copyIds: ["c-1", "c-2"],
            listedAt: new Date(),
          },
        ],
        buying: async () => [
          { id: "e-1", cardId: "yasuo", printingId: null, quantity: 3, priceCents: 250 },
          { id: "e-2", cardId: "jinx", printingId: "p-fr", quantity: 1, priceCents: null },
        ],
      },
    });

    expect(await readStoreLists(repos, account, "Hexgate")).toEqual({
      store: "Hexgate",
      currency: "USD",
      selling: [
        {
          id: "p-promo",
          card: "OGN-001",
          finish: "foil",
          language: "EN",
          artVariant: "normal",
          promo: ["promo"],
          condition: "good",
          priceCents: 400,
          quantity: 2,
          reserved: 1,
        },
      ],
      buying: [
        { card: "OGN-050", version: null, priceCents: 250, quantity: 3 },
        {
          card: "OGN-001",
          version: {
            id: "p-fr",
            finish: "normal",
            language: "FR",
            artVariant: "normal",
            promo: [],
          },
          priceCents: null,
          quantity: 1,
        },
      ],
    });
  });
});

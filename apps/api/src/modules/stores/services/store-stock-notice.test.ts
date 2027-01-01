import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";

const sendChannelEmail = vi.hoisted(() =>
  vi.fn(
    async (
      _deps: unknown,
      _to: { userId: string; email: string },
      _channel: string,
      _build: (links: { unsubscribeUrl: string }) => { subject: string; html: string },
    ) => true,
  ),
);
vi.mock("../../../email.js", () => ({ sendChannelEmail }));

const { sendStoreStockNotices } = await import("./store-stock-notice.js");

const SINCE = new Date("2027-01-01T08:00:00Z");
const UNTIL = new Date("2027-01-02T08:00:00Z");
const LISTED = new Date("2027-01-01T12:00:00Z");

const recipient = (userId: string, storeId = "hexgate") => ({
  userId,
  email: `${userId}@example.invalid`,
  name: "Vi",
  displayLocale: "en",
  storeId,
  storeSlug: storeId,
  storeName: storeId === "hexgate" ? "Hexgate" : "Zaun Cards",
  managedSince: null,
  proPaidUntil: null,
});
const line = (printingId: string) => ({
  printingId,
  condition: "near-mint",
  priceCents: 250,
  quantity: 2,
  listedAt: LISTED,
});
const wish = (cardId: string, addedAt?: Date) => ({
  kind: "card",
  cardId,
  id: addedAt === undefined ? null : `entry-${cardId}`,
  source: addedAt === undefined ? "rule" : "manual",
  addedAt,
});

function makeDeps(options: {
  recipients: object[];
  selling?: Record<string, object[]>;
  wishes?: Record<string, object[]>;
  visibility?: string;
  isSwitchedOff?: boolean;
  proStartsOn?: string;
}) {
  const listForUser = vi.fn(async (_userId: string, _intent: string) => [
    { id: "l", kind: "card" },
  ]);
  const repos = {
    siteSettings: {
      getBool: async () => (options.isSwitchedOff ? false : undefined),
      getValue: async () => options.proStartsOn ?? null,
    },
    storeRequests: {
      stockNoticeRecipients: async () => options.recipients,
      conditionLabels: async () => new Map([["near-mint", "Near Mint"]]),
    },
    storeAccounts: {
      get: async (storeId: string) => ({
        storeId,
        sellingVisibility: options.visibility ?? "groups",
      }),
      sellingListedBetween: vi.fn(
        async (account: { storeId: string }, _since: Date, _until: Date) =>
          options.selling?.[account.storeId] ?? [],
      ),
      currencyOf: async () => "EUR",
    },
    lists: {
      listForUser,
      entriesWithDetails: async (_listId: string, _kind: string, userId: string) =>
        options.wishes?.[userId] ?? [],
      printingCardIds: async (ids: string[]) =>
        ids.map((id) => ({ id, cardIds: [id.replace("p-", "")] })),
      entryCreatedAt: async (ids: string[]) => {
        const all = Object.values(options.wishes ?? {}).flat() as { id: string; addedAt: Date }[];
        return new Map(
          all.filter((entry) => ids.includes(entry.id)).map((entry) => [entry.id, entry.addedAt]),
        );
      },
    },
    catalog: {
      printingNamesByIds: async () =>
        new Map([
          ["p-jinx", "Jinx"],
          ["p-vi", "Vi"],
        ]),
    },
  } as unknown as Repos;
  const error = vi.fn();
  const deps = {
    repos,
    appBaseUrl: "https://example.invalid",
    log: { error },
  } as unknown as EmailDeps & { repos: Repos };
  return { deps, listForUser, error };
}

function sentEmail(call = 0) {
  const [, to, channel, build] = sendChannelEmail.mock.calls[call] ?? [];
  return { to, channel, ...build?.({ unsubscribeUrl: "https://example.invalid/u" }) };
}

beforeEach(() => {
  sendChannelEmail.mockClear();
  sendChannelEmail.mockResolvedValue(true);
});

describe("sendStoreStockNotices", () => {
  it("emails the cards wished before the store listed them, and only those", async () => {
    const { deps } = makeDeps({
      recipients: [recipient("player-1")],
      selling: { hexgate: [line("p-jinx"), line("p-vi"), line("p-ekko")] },
      wishes: {
        "player-1": [
          wish("jinx", new Date("2026-12-01T00:00:00Z")),
          wish("ekko", new Date("2027-01-01T15:00:00Z")),
        ],
      },
    });

    expect(await sendStoreStockNotices(deps, SINCE, UNTIL)).toEqual({
      recipients: 1,
      emailsSent: 1,
      cards: 1,
      failed: 0,
    });
    const email = sentEmail();
    expect(email.channel).toBe("storeStock");
    expect(email.to).toMatchObject({ userId: "player-1" });
    expect(email.subject).toBe("New at Hexgate: cards from your wishlists");
    expect(email.html).toContain("2× Jinx");
    expect(email.html).toContain("Near Mint · €2.50");
    expect(email.html).toContain("https://example.invalid/stores/hexgate/cards");
    expect(email.html).not.toContain("Vi</strong>");
  });

  it("puts several stores into one email and names the first in the subject", async () => {
    const { deps } = makeDeps({
      recipients: [recipient("player-1"), recipient("player-1", "zaun-cards")],
      selling: { hexgate: [line("p-jinx")], "zaun-cards": [line("p-jinx")] },
      wishes: { "player-1": [wish("jinx")] },
    });

    expect(await sendStoreStockNotices(deps, SINCE, UNTIL)).toMatchObject({
      emailsSent: 1,
      cards: 2,
    });
    expect(sentEmail().subject).toBe("New at Hexgate and 1 more: cards from your wishlists");

    sendChannelEmail.mockClear();
    const french = makeDeps({
      recipients: [
        { ...recipient("player-1"), displayLocale: "fr" },
        { ...recipient("player-1", "zaun-cards"), displayLocale: "fr" },
      ],
      selling: { hexgate: [line("p-jinx")], "zaun-cards": [line("p-jinx")] },
      wishes: { "player-1": [wish("jinx")] },
    });
    await sendStoreStockNotices(french.deps, SINCE, UNTIL);
    expect(sentEmail().subject).toContain("et 1 autre :");
  });

  it("asks each store for the lines of the run's window, and reads no lists without any", async () => {
    const { deps, listForUser } = makeDeps({
      recipients: [recipient("player-1")],
      wishes: { "player-1": [wish("jinx")] },
    });

    expect(await sendStoreStockNotices(deps, SINCE, UNTIL)).toMatchObject({
      recipients: 1,
      emailsSent: 0,
    });
    expect(deps.repos.storeAccounts.sellingListedBetween).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: "hexgate" }),
      SINCE,
      UNTIL,
    );
    expect(listForUser).not.toHaveBeenCalled();
    expect(sendChannelEmail).not.toHaveBeenCalled();
  });

  it("mails the other stores when one store's stock cannot be read", async () => {
    const { deps, error } = makeDeps({
      recipients: [recipient("player-1"), recipient("player-1", "zaun-cards")],
      selling: { "zaun-cards": [line("p-jinx")] },
      wishes: { "player-1": [wish("jinx")] },
    });
    vi.mocked(deps.repos.storeAccounts.sellingListedBetween).mockRejectedValueOnce(
      new Error("db hiccup"),
    );

    expect(await sendStoreStockNotices(deps, SINCE, UNTIL)).toMatchObject({
      emailsSent: 1,
      failed: 1,
    });
    expect(error).toHaveBeenCalledTimes(1);
    expect(sentEmail().subject).toBe("New at Zaun Cards: cards from your wishlists");
  });

  it("sends nothing for a private list, a store without Store Pro, or with emails switched off", async () => {
    const base = {
      recipients: [recipient("player-1")],
      selling: { hexgate: [line("p-jinx")] },
      wishes: { "player-1": [wish("jinx")] },
    };
    const lapsed = {
      ...base,
      recipients: [{ ...recipient("player-1"), managedSince: new Date("2020-01-01T00:00:00Z") }],
      proStartsOn: "2020-01-01",
    };
    for (const options of [
      { ...base, visibility: "private" },
      lapsed,
      { ...base, isSwitchedOff: true },
    ]) {
      await sendStoreStockNotices(makeDeps(options).deps, SINCE, UNTIL);
    }
    expect(sendChannelEmail).not.toHaveBeenCalled();
  });

  it("keeps going when one member's email fails", async () => {
    const { deps, error } = makeDeps({
      recipients: [recipient("player-1"), recipient("player-2"), recipient("player-3")],
      selling: { hexgate: [line("p-jinx")] },
      wishes: {
        "player-1": [wish("jinx")],
        "player-2": [wish("jinx")],
        "player-3": [wish("jinx")],
      },
    });
    (deps.repos.lists.entriesWithDetails as unknown) = vi.fn(
      async (_listId: string, _kind: string, userId: string) => {
        if (userId === "player-1") {
          throw new Error("db hiccup");
        }
        return [wish("jinx")];
      },
    );
    sendChannelEmail.mockResolvedValueOnce(false);

    expect(await sendStoreStockNotices(deps, SINCE, UNTIL)).toEqual({
      recipients: 3,
      emailsSent: 1,
      cards: 1,
      failed: 2,
    });
    expect(error).toHaveBeenCalledTimes(1);
  });
});

import type { StoreRequestLine } from "@openrift/shared/contracts/store-requests";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import type { AppError } from "../../../errors.js";
import type { StoreAccount } from "../repositories/store-accounts.js";

const trades = vi.hoisted(() => ({
  createStoreTrade: vi.fn(async () => ({ id: "trade-1", printingId: "p-jinx", quantity: 2 })),
  acceptTrade: vi.fn(async () => ({ id: "trade-1" })),
  declineTrade: vi.fn(async () => ({ id: "trade-1" })),
  cancelTrade: vi.fn(async () => ({ id: "trade-1" })),
  applyTradeSync: vi.fn(async () => ({ id: "trade-1", quantity: 2 })),
  skipTradeSync: vi.fn(async () => ({ id: "trade-1", quantity: 2 })),
}));
vi.mock("../../groups/services/card-trades.js", () => trades);

vi.mock("../../groups/lib/card-trade-presenters.js", () => ({
  toCardTradeResponse: (row: { id: string }) => ({ id: row.id }),
}));

const { answerStoreRequest, sendStoreRequest } = await import("./store-requests.js");

const STORE = { id: "store-1" };
const ACCOUNT = {
  storeId: "store-1",
  userId: "store-account",
  sellingVisibility: "groups",
  buyingVisibility: "groups",
} as StoreAccount;
const GROUP = { id: "g-1", slug: "regulars", name: "Regulars" };
const SECOND = { id: "g-2", slug: "locals", name: "Locals" };
const SALE: StoreRequestLine = {
  list: "selling",
  printingId: "p-jinx",
  condition: "near-mint",
  priceCents: 250,
  quantity: 2,
};
const OFFER: StoreRequestLine = {
  list: "buying",
  wantedPrintingId: null,
  cardId: "jinx",
  printingId: "p-jinx",
  quantity: 1,
};
const SALE_TRADE = {
  id: "trade-1",
  role: "giver" as const,
  playerUserId: "player-1",
  quantity: 2,
  line: { printingId: "p-jinx", condition: "near-mint", priceCents: 250 },
};

function makeRepos(options: {
  account?: StoreAccount;
  groups?: object[];
  staff?: string[];
  free?: string[];
  buying?: object[];
  supplyIn?: string[];
  wish?: object;
}) {
  const setStaffActor = vi.fn(async () => undefined);
  const setLine = vi.fn(async () => undefined);
  const decrementEntryQuantity = vi.fn(async () => undefined);
  const lockStore = vi.fn(async () => undefined);
  const repos = {
    storeAccounts: {
      get: async () => options.account ?? ACCOUNT,
      buying: async () =>
        options.buying ?? [
          { id: "e-1", cardId: "jinx", printingId: null, quantity: 3, priceCents: 100 },
        ],
      lockStore,
    },
    storeRequests: {
      memberGroups: async () => options.groups ?? [GROUP],
      staffUserIds: async () => options.staff ?? ["staff-1"],
      freeCopiesForSale: vi.fn(async () => options.free ?? ["c-1", "c-2", "c-3"]),
      wishFor: vi.fn(async () => options.wish),
      frontCardId: async () => "jinx",
      setLine,
      tradeOfAccount: vi.fn(async () => SALE_TRADE),
      setStaffActor,
      details: async () => [
        { tradeId: "trade-1", staffName: "Ekko", condition: "near-mint", priceCents: 250 },
      ],
    },
    friendGroupMatches: {
      giverPrintingSupply: async ({ groupId }: { groupId: string }) => ({
        hasAny: (options.supplyIn ?? ["g-1"]).includes(groupId),
      }),
    },
    lists: {
      printingCardIds: async (ids: string[]) =>
        ids.map((id) => ({ id, cardIds: ["jinx-back", "jinx"] })),
      decrementEntryQuantity,
    },
    cardTrades: {
      getDtoRowByIdForUser: async (id: string) => ({ id }),
      getById: async () => ({ receiverWishEntryId: "e-1" }),
    },
  } as unknown as Repos;
  const transact: Transact = (run) => run(repos);
  return { repos, transact, setStaffActor, setLine, decrementEntryQuantity, lockStore };
}

const send = (
  made: ReturnType<typeof makeRepos>,
  line: StoreRequestLine,
  callerUserId = "player-1",
) => sendStoreRequest(made, { store: STORE, callerUserId, line });

const failure = async (promise: Promise<unknown>) =>
  (await promise.catch((error: unknown) => error)) as AppError;

const status = async (promise: Promise<unknown>) => {
  const error = await failure(promise);
  return error.status;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("sendStoreRequest", () => {
  it("refuses people outside the store's groups and the store's own staff", async () => {
    expect(await status(send(makeRepos({ groups: [] }), SALE))).toBe(403);
    expect(await status(send(makeRepos({ staff: ["player-1"] }), SALE))).toBe(403);
    expect(trades.createStoreTrade).not.toHaveBeenCalled();
  });

  it("records the condition and price asked for and names no copies", async () => {
    const made = makeRepos({});
    await send(made, SALE);

    const [, input] = vi.mocked(trades.createStoreTrade).mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>,
    ];
    expect(input).toMatchObject({
      role: "receiver",
      storeUserId: "store-account",
      cardId: "jinx",
    });
    expect(input).not.toHaveProperty("copyIds");
    expect(made.setLine).toHaveBeenCalledWith("trade-1", SALE);
  });

  it("files the request under the side of the card the player wishes for", async () => {
    const wish = { id: "wish-1", quantity: 4, cardId: "jinx-back" };
    const made = makeRepos({ wish });
    await send(made, SALE);

    expect(made.repos.storeRequests.wishFor).toHaveBeenCalledWith("player-1", "p-jinx", [
      "jinx",
      "jinx-back",
    ]);
    expect(trades.createStoreTrade).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ cardId: "jinx-back", wish: { entryId: "wish-1", quantity: 4 } }),
    );
  });

  it("refuses a card that is hidden, gone, or short of the asked number", async () => {
    const hidden = makeRepos({ account: { ...ACCOUNT, sellingVisibility: "private" } });
    expect(await status(send(hidden, SALE))).toBe(404);
    expect(await status(send(makeRepos({ free: [] }), SALE))).toBe(404);

    const short = await failure(send(makeRepos({ free: ["c-1"] }), SALE));
    expect(short.status).toBe(409);
    expect(short.message).toBe("Only 1 copy is still available");
  });

  it("offers in the group the card is shared with, at the store's price", async () => {
    const made = makeRepos({ groups: [GROUP, SECOND], supplyIn: ["g-2"] });
    await send(made, OFFER);

    expect(trades.createStoreTrade).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        groupId: "g-2",
        role: "giver",
        wish: { entryId: "e-1", quantity: 3 },
      }),
    );
    expect(made.setLine).toHaveBeenCalledWith("trade-1", { condition: null, priceCents: 100 });
  });

  it("refuses an offer of another version or of a card shared with none of the groups", async () => {
    const exact = makeRepos({
      buying: [{ id: "e-2", cardId: "jinx", printingId: "p-jinx-alt", quantity: 1 }],
    });
    expect(await status(send(exact, { ...OFFER, wantedPrintingId: "p-jinx-alt" }))).toBe(400);

    const unshared = await failure(
      send(makeRepos({ groups: [GROUP, SECOND], supplyIn: [] }), OFFER),
    );
    expect(unshared.message).toBe(
      "Put this card on a tradelist you share with Regulars, Locals first",
    );
    expect(await status(send(makeRepos({ buying: [] }), OFFER))).toBe(404);
  });
});

describe("answerStoreRequest", () => {
  const answer = (
    made: ReturnType<typeof makeRepos>,
    action: "accept" | "decline" | "settle",
    staffUserId = "staff-1",
  ) => answerStoreRequest(made, { account: ACCOUNT, staffUserId, tradeId: "trade-1", action });

  it("accepts a sale with copies from the line the player asked for", async () => {
    const made = makeRepos({});
    const request = await answer(made, "accept");

    expect(made.lockStore).toHaveBeenCalledWith("store-1");
    expect(made.repos.storeRequests.freeCopiesForSale).toHaveBeenCalledWith(
      ACCOUNT,
      SALE_TRADE.line,
    );
    expect(trades.acceptTrade).toHaveBeenCalledWith(
      expect.any(Function),
      "trade-1",
      "store-account",
      ["c-1", "c-2"],
    );
    expect(made.setStaffActor).toHaveBeenCalledWith("trade-1", "staff-1");
    expect(request).toEqual({
      id: "trade-1",
      staffName: "Ekko",
      condition: "near-mint",
      priceCents: 250,
    });
  });

  it("refuses to accept once the line has too few copies left, and substitutes none", async () => {
    const error = await failure(answer(makeRepos({ free: ["c-1"] }), "accept"));

    expect(error.status).toBe(409);
    expect(trades.acceptTrade).not.toHaveBeenCalled();
  });

  it("refuses a staff member's answer to their own request", async () => {
    const made = makeRepos({});
    expect(await status(answer(made, "accept", "player-1"))).toBe(403);
    expect(trades.acceptTrade).not.toHaveBeenCalled();
    expect(made.setStaffActor).not.toHaveBeenCalled();
  });

  it("answers 404 for a trade the store has no part in", async () => {
    const made = makeRepos({});
    vi.mocked(made.repos.storeRequests.tradeOfAccount).mockResolvedValueOnce(undefined);

    expect(await status(answer(made, "decline"))).toBe(404);
    expect(trades.declineTrade).not.toHaveBeenCalled();
  });

  it("hands a sold card over through the store's stock", async () => {
    const made = makeRepos({});
    await answer(made, "settle");

    expect(trades.applyTradeSync).toHaveBeenCalledWith(
      expect.any(Function),
      "trade-1",
      "store-account",
    );
    expect(made.decrementEntryQuantity).not.toHaveBeenCalled();
  });

  it("takes a bought card off the cards the store wants", async () => {
    const made = makeRepos({});
    vi.mocked(made.repos.storeRequests.tradeOfAccount).mockResolvedValueOnce({
      ...SALE_TRADE,
      role: "receiver",
    });
    await answer(made, "settle");

    expect(trades.skipTradeSync).toHaveBeenCalled();
    expect(trades.applyTradeSync).not.toHaveBeenCalled();
    expect(made.decrementEntryQuantity).toHaveBeenCalledWith("e-1", "store-account", 2);
  });
});

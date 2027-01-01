import { describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { AppError } from "../../../errors.js";
import type { CardTradeDtoRow, LiveCardTrade } from "../repositories/card-trades-shared.js";
import {
  acceptTrade,
  applyTradeSync,
  createTrade,
  listTradeCopyOptions,
  otherCardWishDecrements,
  setTradeQuantity,
  skipTradeSync,
} from "./card-trades.js";

function mockTransact(trxRepos: Repos): Transact {
  return (fn) => fn(trxRepos) as any;
}

const TRADE = {
  id: "trade-1",
  groupId: "group-1",
  giverUserId: "giver-1",
  receiverUserId: "receiver-1",
  // assertRecipient rejects the initiator accepting their own trade, so the
  // giver is the initiator here and the receiver calls acceptTrade below.
  initiator: "giver",
  printingId: "printing-1",
  quantity: 1,
  status: "pending",
} as unknown as LiveCardTrade;

/** What the mutations reload through the presenter; no test reads past the id. */
const DTO_ROW: CardTradeDtoRow = {
  id: TRADE.id,
  groupId: "group-1",
  groupSlug: "summoner-skirmish",
  groupLiveName: "Summoner Skirmish",
  groupSnapshotName: null,
  giverUserId: "giver-1",
  receiverUserId: "receiver-1",
  initiator: "giver",
  printingId: "printing-1",
  cardId: "card-1",
  quantity: 1,
  status: "pending",
  giverSyncAppliedAt: null,
  receiverSyncAppliedAt: null,
  receiverWishEntryId: null,
  createdAt: new Date("2026-03-17T00:00:00.000Z"),
  updatedAt: new Date("2026-03-17T00:00:00.000Z"),
  acceptedAt: null,
  completedAt: null,
  closedAt: null,
  expiresAt: null,
  isAutoAccepted: false,
  recipientSeenAt: null,
  giverName: "Ekko",
  giverImage: null,
  giverEmail: "ekko@example.com",
  receiverName: "Jinx",
  receiverImage: null,
  receiverEmail: "jinx@example.com",
  counterpartyContacts: [],
};

describe("applyTradeSync overlapping receiver settlements and retries", () => {
  it.each([undefined, 3, "retry", "skip-retry", "full-retry"] as const)(
    "does not credit extra copies for an overlapping settlement or retry (%s)",
    async (quantity) => {
      const original = {
        ...DTO_ROW,
        giverUserId: "giver-1",
        receiverUserId: "receiver-1",
        quantity: 3,
        status: "reserved" as LiveCardTrade["status"],
        giverSyncAppliedAt: new Date("2026-03-18T00:00:00.000Z"),
        receiverWishEntryId: null,
      };
      const rows = new Map([[original.id, original]]);
      const requests = new Map<string, { fingerprint: string; settledTradeId: string }>();
      const read = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      let pauseFirstRead = typeof quantity !== "string";
      let credited = 0;
      const repos = {
        cardTrades: {
          getSettlementRequest: async (_tradeId: string, _userId: string, requestId: string) =>
            requests.get(requestId),
          recordSettlementRequest: async (request: {
            requestId: string;
            fingerprint: string;
            settledTradeId: string;
          }) => {
            requests.set(request.requestId, request);
          },
          getById: async (id: string, options?: { forUpdate?: boolean }) => {
            const snapshot = { ...rows.get(id)! };
            if (pauseFirstRead) {
              pauseFirstRead = false;
              read.resolve();
              await resume.promise;
            }
            // A locking read sees the committed split when it acquires the row lock.
            return options?.forUpdate ? { ...rows.get(id)! } : snapshot;
          },
          reserveQuantityForSplit: async (id: string, reserved: number) => {
            const row = rows.get(id)!;
            if (row.receiverSyncAppliedAt !== null || row.quantity <= reserved) {
              return 0;
            }
            row.quantity -= reserved;
            return 1;
          },
          createSettledSplit: async (values: { from: typeof original; quantity: number }) => {
            const split = {
              ...values.from,
              id: `split-${rows.size}`,
              quantity: values.quantity,
              receiverSyncAppliedAt: new Date(),
            };
            rows.set(split.id, split);
            return split;
          },
          listReservedCopyIds: async () => [],
          setReceiverSyncApplied: async (id: string) => {
            const row = rows.get(id)!;
            if (row.receiverSyncAppliedAt !== null) {
              return 0;
            }
            row.receiverSyncAppliedAt = new Date();
            return 1;
          },
          markCompletedWhenBothSettled: async (id: string) => {
            const row = rows.get(id)!;
            if (row.giverSyncAppliedAt !== null && row.receiverSyncAppliedAt !== null) {
              row.status = "completed";
              return 1;
            }
            return 0;
          },
          getDtoRowByIdForUser: async (id: string) => rows.get(id),
        },
        collections: {
          ensureInbox: async () => "inbox-1",
          listIdAndNameByIds: async () => [{ id: "inbox-1", name: "Inbox" }],
        },
        users: { getById: async () => ({ name: "Ekko" }) },
        copies: {
          insertBatch: async (values: { printingId: string; collectionId: string }[]) => {
            credited += values.length;
            return values.map((value, index) => ({ ...value, id: `copy-${credited}-${index}` }));
          },
        },
        collectionEvents: { insert: async () => undefined },
      } as unknown as Repos;
      const transact = mockTransact(repos);
      if (typeof quantity === "string") {
        const settle = quantity === "skip-retry" ? skipTradeSync : applyTradeSync;
        const request = {
          quantity: quantity === "full-retry" ? 3 : 1,
          requestId: crypto.randomUUID(),
        };
        const first = await settle(transact, original.id, original.receiverUserId, request);
        const replay = await settle(transact, original.id, original.receiverUserId, request);
        expect(replay.id).toBe(first.id);
        const expectedCopies = quantity === "skip-retry" ? 0 : request.quantity;
        expect(credited).toBe(expectedCopies);
        await expect(
          settle(transact, original.id, original.receiverUserId, {
            ...request,
            quantity: 2,
          }),
        ).rejects.toMatchObject({ status: 409 });
        expect(credited).toBe(expectedCopies);
        const otherAction = quantity === "skip-retry" ? applyTradeSync : skipTradeSync;
        await expect(
          otherAction(transact, original.id, original.receiverUserId, request),
        ).rejects.toMatchObject({ status: 409 });
        if (quantity !== "retry") {
          return;
        }
        await applyTradeSync(transact, original.id, original.receiverUserId, {
          quantity: 1,
          requestId: crypto.randomUUID(),
        });
        expect(credited).toBe(2);
        return;
      }
      const full = applyTradeSync(transact, original.id, original.receiverUserId, { quantity });
      await read.promise;
      try {
        await applyTradeSync(transact, original.id, original.receiverUserId, { quantity: 1 });
      } finally {
        resume.resolve();
      }
      if (quantity === undefined) {
        await full;
        expect(credited).toBe(3);
      } else {
        await expect(full).rejects.toMatchObject({ status: 409 });
        expect(credited).toBe(1);
      }
    },
  );
});

describe("acceptTrade cross-claim with a concurrent loan", () => {
  it("409s and never pins when the locked copy was pinned to a loan after the supply read", async () => {
    const pinCopies = vi.fn(async () => undefined);
    const markReserved = vi.fn(async () => 1);
    const repos = {
      cardTrades: {
        getById: vi.fn(async () => TRADE),
        lockIncoming: vi.fn(async () => undefined),
        pinCopies,
        markReserved,
      },
      friendGroupMatches: {
        giverPrintingSupply: vi.fn(async () => ({
          unreservedCopyIds: ["copy-1"],
          hasAny: true,
        })),
      },
      copies: {
        lockByIds: vi.fn(async (ids: string[]) => ids),
      },
      loans: {
        filterLoanedCopyIds: vi.fn(async () => ["copy-1"]),
      },
    } as unknown as Repos;

    const result = await acceptTrade(mockTransact(repos), TRADE.id, TRADE.receiverUserId).catch(
      (error: unknown) => error,
    );

    expect(result).toBeInstanceOf(AppError);
    expect((result as AppError).status).toBe(409);
    expect(pinCopies).not.toHaveBeenCalled();
    expect(markReserved).not.toHaveBeenCalled();
  });
});

const GROUP = { id: "group-1", slug: "summoner-skirmish" };

const MATCH_ROW = {
  printingId: "printing-1",
  buyEntryId: "wish-1",
  cardId: "card-1",
  buyQuantity: 3,
};

const OFFER = {
  ...TRADE,
  id: "offer-1",
  quantity: 1,
  receiverWishEntryId: "wish-1",
} as unknown as LiveCardTrade;

/** Rows as `listPendingForGiverPrinting` returns them: oldest first, which the sweep relies on. */
interface Pending {
  id: string;
  groupId: string;
  quantity: number;
  initiator: "giver" | "receiver";
}

/**
 * `supplyByGroup`: the giver's unreserved copies per group.
 * `pending`: the giver's other live trades across every group.
 */
function supplyRepos(supplyByGroup: Record<string, string[]>, pending: Pending[] = []) {
  const listPendingForGiverPrinting = vi.fn(async () => pending);
  const giverPrintingSupply = vi.fn(async ({ groupId }: { groupId: string }) => {
    const copies = supplyByGroup[groupId] ?? [];
    return { unreservedCopyIds: copies, hasAny: copies.length > 0 };
  });
  const create = vi.fn(async () => ({ id: "trade-new" }) as unknown as LiveCardTrade);
  const setPendingQuantity = vi.fn(async () => 1);
  const setRequestedCopies = vi.fn(async () => undefined);
  const repos = {
    friendGroups: {
      getBySlugOrPrevious: vi.fn(async () => GROUP),
      getMembership: vi.fn(async () => ({ role: "member" })),
    },
    friendGroupMatches: {
      othersHaveYourWants: vi.fn(async () => [MATCH_ROW]),
      othersWantYourHaves: vi.fn(async () => [MATCH_ROW]),
      giverPrintingSupply,
    },
    cardTrades: {
      lockSupply: vi.fn(async () => undefined),
      lockIncoming: vi.fn(async () => undefined),
      reservedIncomingQuantity: vi.fn(async () => 0),
      getLiveTrade: vi.fn(async () => undefined),
      listPendingForGiverPrinting,
      create,
      setPendingQuantity,
      setRequestedCopies,
      getById: vi.fn(async () => OFFER),
      getDtoRowByIdForUser: vi.fn(async () => ({ ...DTO_ROW, id: "trade-new" })),
    },
    lists: {
      raiseEntryQuantityTo: vi.fn(async () => undefined),
    },
    users: { isStoreAccount: vi.fn(async () => false) },
  } as unknown as Repos;
  return {
    repos,
    listPendingForGiverPrinting,
    giverPrintingSupply,
    create,
    setPendingQuantity,
    setRequestedCopies,
  };
}

function runCreate(
  repos: Repos,
  role: "giver" | "receiver",
  quantity: number,
  copyIds?: string[],
): Promise<unknown> {
  return createTrade(
    { repos, transact: mockTransact(repos) },
    {
      callerUserId: role === "giver" ? "giver-1" : "receiver-1",
      groupSlug: GROUP.slug,
      counterpartyUserId: role === "giver" ? "receiver-1" : "giver-1",
      role,
      printingId: MATCH_ROW.printingId,
      quantity,
      copyIds,
    },
  ).catch((error: unknown) => error);
}

describe("createTrade supply accounting", () => {
  it("refuses a second offer of the giver's only copy", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] }, [
      { id: "existing-offer", groupId: GROUP.id, quantity: 1, initiator: "giver" },
    ]);

    const result = await runCreate(repos, "giver", 1);

    expect(result).toBeInstanceOf(AppError);
    expect((result as AppError).status).toBe(409);
    expect((result as AppError).message).toBe("Only 0 copies are still available");
    expect(create).not.toHaveBeenCalled();
  });

  it("reports the netted available count, not the raw copy count", async () => {
    const { repos } = supplyRepos({ [GROUP.id]: ["copy-1", "copy-2", "copy-3"] }, [
      { id: "existing-offer", groupId: GROUP.id, quantity: 2, initiator: "giver" },
    ]);

    const result = await runCreate(repos, "giver", 2);

    expect((result as AppError).message).toBe("Only 1 copy is still available");
  });

  it("reads the giver's pending trades across every group, not just the caller's", async () => {
    const { repos, listPendingForGiverPrinting, create } = supplyRepos({
      [GROUP.id]: ["copy-1"],
    });

    await runCreate(repos, "giver", 1);

    expect(listPendingForGiverPrinting).toHaveBeenCalledWith("giver-1", "printing-1");
    expect(create).toHaveBeenCalled();
  });

  it("nets a request against the giver's supply, not the caller's", async () => {
    const { repos, listPendingForGiverPrinting, create } = supplyRepos({
      [GROUP.id]: ["copy-1"],
    });

    await runCreate(repos, "receiver", 1);

    expect(listPendingForGiverPrinting).toHaveBeenCalledWith("giver-1", "printing-1");
    expect(create).toHaveBeenCalled();
  });

  it("takes the giver's supply lock before checking supply and creating the offer", async () => {
    const { repos, create, listPendingForGiverPrinting } = supplyRepos({ [GROUP.id]: ["copy-1"] });

    await runCreate(repos, "receiver", 1);

    expect(repos.cardTrades.lockSupply).toHaveBeenCalledWith(GROUP.id, "giver-1", "printing-1");
    expect(repos.cardTrades.lockSupply).toHaveBeenCalledBefore(listPendingForGiverPrinting);
    expect(create).toHaveBeenCalled();
  });

  it("refuses a request for a copy the giver already offered elsewhere", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] }, [
      { id: "existing-offer", groupId: GROUP.id, quantity: 1, initiator: "giver" },
    ]);

    const result = await runCreate(repos, "receiver", 1);

    expect((result as AppError).status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it("lets a second offer through when it draws on a different group's copies", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-b"], "group-a": ["copy-a"] }, [
      { id: "offer-in-group-a", groupId: "group-a", quantity: 1, initiator: "giver" },
    ]);

    const result = await runCreate(repos, "giver", 1);

    expect(result).not.toBeInstanceOf(AppError);
    expect(create).toHaveBeenCalled();
  });
});

describe("createTrade beyond the wished quantity", () => {
  const FOUR = { [GROUP.id]: ["copy-1", "copy-2", "copy-3", "copy-4"] };

  it("raises the requester's wish entry to the requested count", async () => {
    const { repos, create } = supplyRepos(FOUR);

    await runCreate(repos, "receiver", 4);

    expect(create).toHaveBeenCalled();
    expect(repos.lists.raiseEntryQuantityTo).toHaveBeenCalledWith("wish-1", "receiver-1", 4);
  });

  it("leaves the wish entry alone within the wished count", async () => {
    const { repos } = supplyRepos(FOUR);

    await runCreate(repos, "receiver", 2);

    expect(repos.lists.raiseEntryQuantityTo).not.toHaveBeenCalled();
  });

  it("still refuses an offer beyond what the other side wants", async () => {
    const { repos, create } = supplyRepos(FOUR);

    const result = await runCreate(repos, "giver", 4);

    expect((result as AppError).status).toBe(400);
    expect((result as AppError).message).toBe("They only want 3 of this card");
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses a request beyond a rule-only wish, which has no entry to raise", async () => {
    const { repos, create } = supplyRepos(FOUR);
    vi.mocked(repos.friendGroupMatches.othersHaveYourWants).mockResolvedValueOnce([
      { ...MATCH_ROW, buyEntryId: null },
    ] as never);

    const result = await runCreate(repos, "receiver", 4);

    expect((result as AppError).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("createTrade on a double-sided printing", () => {
  it("binds the wish for the card the request names", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });
    vi.mocked(repos.friendGroupMatches.othersHaveYourWants).mockResolvedValue([
      MATCH_ROW,
      { ...MATCH_ROW, cardId: "card-2", buyEntryId: "wish-2", buyQuantity: 1 },
    ] as never);

    await createTrade(
      { repos, transact: mockTransact(repos) },
      {
        callerUserId: "receiver-1",
        groupSlug: GROUP.slug,
        counterpartyUserId: "giver-1",
        role: "receiver",
        printingId: MATCH_ROW.printingId,
        cardId: "card-2",
        quantity: 1,
      },
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ receiverWishEntryId: "wish-2", cardId: "card-2" }),
    );
  });
});

describe("createTrade on a printing wish from the second side", () => {
  it("binds the printing wish when no row names the requested card", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });

    await createTrade(
      { repos, transact: mockTransact(repos) },
      {
        callerUserId: "receiver-1",
        groupSlug: GROUP.slug,
        counterpartyUserId: "giver-1",
        role: "receiver",
        printingId: MATCH_ROW.printingId,
        cardId: "card-2",
        quantity: 1,
      },
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ receiverWishEntryId: "wish-1", cardId: "card-1" }),
    );
  });
});

describe("createTrade request email", () => {
  it("claims and sends the instant email after the trade transaction has committed", async () => {
    const { repos: trxRepos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });
    create.mockResolvedValue({
      ...TRADE,
      id: "trade-new",
      initiator: "receiver",
    } as unknown as LiveCardTrade);
    let inTransaction = false;
    const transact: Transact = async (fn) => {
      inTransaction = true;
      try {
        return await fn(trxRepos);
      } finally {
        inTransaction = false;
      }
    };
    const steps: string[] = [];
    const record = (step: string) => steps.push(inTransaction ? `${step} in transaction` : step);
    const repos = {
      siteSettings: { getBool: vi.fn(async () => null) },
      userPreferences: {
        getEmailNotificationContext: vi.fn(async () => ({
          email: "ekko@example.com",
          emailVerified: true,
          name: "Ekko",
          displayLocale: "en",
          emailNotifications: { tradeRequestCadence: "instant" },
        })),
      },
      cardTrades: {
        claimRequestEmails: vi.fn(async (ids: string[]) => {
          record("claim");
          return ids;
        }),
        getDtoRowByIdForUser: vi.fn(async () => ({ ...DTO_ROW, id: "trade-new" })),
      },
      catalog: { printingNamesByIds: vi.fn(async () => new Map()) },
    } as unknown as Repos;
    const log = { error: vi.fn() };
    const emailDeps = {
      sendEmail: vi.fn(async () => {
        record("send");
      }),
      appBaseUrl: "https://example.test",
      unsubscribeSecret: "secret",
      log,
    } as unknown as EmailDeps;

    await createTrade(
      { repos, transact },
      {
        callerUserId: "receiver-1",
        groupSlug: GROUP.slug,
        counterpartyUserId: "giver-1",
        role: "receiver",
        printingId: MATCH_ROW.printingId,
        quantity: 1,
      },
      emailDeps,
    );

    expect(log.error).not.toHaveBeenCalled();
    expect(steps).toEqual(["claim", "send"]);
  });
});

describe("createTrade with requested copies", () => {
  it("stores the copies the requester asked for", async () => {
    const { repos, create, setRequestedCopies } = supplyRepos({
      [GROUP.id]: ["copy-nm", "copy-lp"],
    });

    await runCreate(repos, "receiver", 1, ["copy-lp"]);

    expect(create).toHaveBeenCalled();
    expect(setRequestedCopies).toHaveBeenCalledWith("trade-new", ["copy-lp"]);
  });

  it("stores nothing for a plain request", async () => {
    const { repos, setRequestedCopies } = supplyRepos({ [GROUP.id]: ["copy-1"] });

    await runCreate(repos, "receiver", 1);

    expect(setRequestedCopies).not.toHaveBeenCalled();
  });

  it("403s when the giver names copies on an offer", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });

    const result = await runCreate(repos, "giver", 1, ["copy-1"]);

    expect((result as AppError).status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it("400s when the copies don't match the quantity", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1", "copy-2"] });

    const result = await runCreate(repos, "receiver", 2, ["copy-1"]);

    expect((result as AppError).status).toBe(400);
    expect((result as AppError).message).toBe("Choose exactly 2 copies");
    expect(create).not.toHaveBeenCalled();
  });

  it("409s on a copy outside the giver's shared supply", async () => {
    const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });

    const result = await runCreate(repos, "receiver", 1, ["hidden-copy"]);

    expect((result as AppError).status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("setTradeQuantity supply accounting", () => {
  it("excludes the resized offer from its own claim", async () => {
    const { repos, listPendingForGiverPrinting, setPendingQuantity } = supplyRepos(
      { [GROUP.id]: ["copy-1", "copy-2", "copy-3"] },
      [{ id: OFFER.id, groupId: GROUP.id, quantity: OFFER.quantity, initiator: "giver" }],
    );

    await setTradeQuantity(mockTransact(repos), OFFER.id, OFFER.giverUserId, 3);

    expect(listPendingForGiverPrinting).toHaveBeenCalledWith("giver-1", "printing-1");
    expect(setPendingQuantity).toHaveBeenCalledWith(OFFER.id, OFFER.giverUserId, 3);
  });

  it("drops the requested copies once the count changes", async () => {
    const { repos, setRequestedCopies } = supplyRepos(
      { [GROUP.id]: ["copy-1", "copy-2", "copy-3"] },
      [{ id: OFFER.id, groupId: GROUP.id, quantity: OFFER.quantity, initiator: "giver" }],
    );

    await setTradeQuantity(mockTransact(repos), OFFER.id, OFFER.giverUserId, 2);

    expect(setRequestedCopies).toHaveBeenCalledWith(OFFER.id, []);
  });

  it("still refuses a resize past the supply another pending offer holds", async () => {
    const { repos, setPendingQuantity } = supplyRepos({ [GROUP.id]: ["copy-1", "copy-2"] }, [
      { id: OFFER.id, groupId: GROUP.id, quantity: OFFER.quantity, initiator: "giver" },
      { id: "other-offer", groupId: GROUP.id, quantity: 1, initiator: "giver" },
    ]);

    const result = await setTradeQuantity(
      mockTransact(repos),
      OFFER.id,
      OFFER.giverUserId,
      2,
    ).catch((error: unknown) => error);

    expect((result as AppError).status).toBe(409);
    expect((result as AppError).message).toBe("Only 1 copy is still available");
    expect(setPendingQuantity).not.toHaveBeenCalled();
  });
});

/** Receiver-initiated, so the giver is the party who accepts it. */
const REQUEST = {
  ...TRADE,
  id: "request-1",
  initiator: "receiver",
} as unknown as LiveCardTrade;

describe("setTradeQuantity against the receiver's demand", () => {
  const FOUR = { [GROUP.id]: ["copy-1", "copy-2", "copy-3", "copy-4"] };

  it("refuses to grow an offer past what the receiver wants and leaves their wish alone", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR, [
      { id: OFFER.id, groupId: GROUP.id, quantity: OFFER.quantity, initiator: "giver" },
    ]);

    const result = await setTradeQuantity(
      mockTransact(repos),
      OFFER.id,
      OFFER.giverUserId,
      4,
    ).catch((error: unknown) => error);

    expect((result as AppError).status).toBe(400);
    expect((result as AppError).message).toBe("They only want 3 of this card");
    expect(repos.lists.raiseEntryQuantityTo).not.toHaveBeenCalled();
    expect(setPendingQuantity).not.toHaveBeenCalled();
  });

  it("grows an offer within the receiver's demand without touching their wish", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR, [
      { id: OFFER.id, groupId: GROUP.id, quantity: OFFER.quantity, initiator: "giver" },
    ]);

    await setTradeQuantity(mockTransact(repos), OFFER.id, OFFER.giverUserId, 3);

    expect(repos.friendGroupMatches.othersWantYourHaves).toHaveBeenCalledWith({
      groupId: GROUP.id,
      viewerUserId: "giver-1",
      counterpartyUserId: "receiver-1",
    });
    expect(repos.lists.raiseEntryQuantityTo).not.toHaveBeenCalled();
    expect(setPendingQuantity).toHaveBeenCalledWith(OFFER.id, OFFER.giverUserId, 3);
  });

  it("refuses to grow an offer the receiver no longer wants", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR);
    vi.mocked(repos.friendGroupMatches.othersWantYourHaves).mockResolvedValueOnce([]);

    const result = await setTradeQuantity(
      mockTransact(repos),
      OFFER.id,
      OFFER.giverUserId,
      2,
    ).catch((error: unknown) => error);

    expect((result as AppError).status).toBe(409);
    expect(setPendingQuantity).not.toHaveBeenCalled();
  });

  it("shrinks an offer without looking up demand", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR);
    vi.mocked(repos.cardTrades.getById).mockResolvedValueOnce({ ...OFFER, quantity: 3 } as never);

    await setTradeQuantity(mockTransact(repos), OFFER.id, OFFER.giverUserId, 2);

    expect(repos.friendGroupMatches.othersWantYourHaves).not.toHaveBeenCalled();
    expect(setPendingQuantity).toHaveBeenCalledWith(OFFER.id, OFFER.giverUserId, 2);
  });

  it("refuses to resize a request to or from a store", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR);
    vi.mocked(repos.users.isStoreAccount).mockImplementation(
      async (userId) => userId === OFFER.receiverUserId,
    );

    const result = await setTradeQuantity(
      mockTransact(repos),
      OFFER.id,
      OFFER.giverUserId,
      1,
    ).catch((error: unknown) => error);

    expect((result as AppError).status).toBe(409);
    expect(setPendingQuantity).not.toHaveBeenCalled();
  });

  it("still raises the requester's own wish when they grow their request", async () => {
    const { repos, setPendingQuantity } = supplyRepos(FOUR);
    vi.mocked(repos.cardTrades.getById).mockResolvedValueOnce({
      ...OFFER,
      initiator: "receiver",
    } as never);

    await setTradeQuantity(mockTransact(repos), OFFER.id, "receiver-1", 4);

    expect(repos.lists.raiseEntryQuantityTo).toHaveBeenCalledWith("wish-1", "receiver-1", 4);
    expect(setPendingQuantity).toHaveBeenCalledWith(OFFER.id, "receiver-1", 4);
  });
});

function candidate(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    printingId: "printing-1",
    collectionId: "col-1",
    collectionName: "Trade Binder",
    condition: null,
    grader: null,
    grade: null,
    notesPublic: null,
    notesPrivate: null,
    isAltered: false,
    isProxy: false,
    links: [],
    ...overrides,
  };
}

/**
 * Every candidate survives the lock and the loan re-check, so the only thing
 * left to decide is which ids get pinned.
 */
function acceptRepos(
  trade: LiveCardTrade,
  candidates: ReturnType<typeof candidate>[],
  requestedCopyIds: string[] = [],
) {
  const pinCopies = vi.fn(async () => undefined);
  const markReserved = vi.fn(async () => 1);
  const markAutoCancelled = vi.fn(async () => 1);
  const listMetadataByIds = vi.fn(async (ids: readonly string[]) =>
    candidates.filter((row) => ids.includes(row.id)),
  );
  const repos = {
    cardTrades: {
      getById: vi.fn(async () => trade),
      lockIncoming: vi.fn(async () => undefined),
      pinCopies,
      markReserved,
      markAutoCancelled,
      listRequestedCopyIds: vi.fn(async () => requestedCopyIds),
      listPendingForGiverPrinting: vi.fn(async () => []),
      getDtoRowByIdForUser: vi.fn(async () => ({ ...DTO_ROW, id: trade.id })),
    },
    friendGroupMatches: {
      giverPrintingSupply: vi.fn(async () => ({
        unreservedCopyIds: candidates.map((row) => row.id),
        hasAny: candidates.length > 0,
      })),
    },
    copies: {
      lockByIds: vi.fn(async (ids: string[]) => ids),
      listMetadataByIds,
    },
    loans: {
      filterLoanedCopyIds: vi.fn(async () => []),
    },
  } as unknown as Repos;
  return { repos, pinCopies, markReserved, markAutoCancelled, listMetadataByIds };
}

function runAccept(repos: Repos, trade: LiveCardTrade, copyIds?: string[]): Promise<unknown> {
  const acceptedBy = trade.initiator === "giver" ? trade.receiverUserId : trade.giverUserId;
  return acceptTrade(mockTransact(repos), trade.id, acceptedBy, copyIds).catch(
    (error: unknown) => error,
  );
}

describe("acceptTrade default copy choice", () => {
  it("pins the plainest copy, leaving the graded one alone", async () => {
    const { repos, pinCopies } = acceptRepos(REQUEST, [
      candidate("copy-graded", { grader: "psa", grade: 10 }),
      candidate("copy-plain"),
    ]);

    await runAccept(repos, REQUEST);

    expect(pinCopies).toHaveBeenCalledWith(REQUEST.id, ["copy-plain"]);
  });

  it("skips the metadata read when the whole stack is going anyway", async () => {
    const { repos, pinCopies, listMetadataByIds } = acceptRepos(REQUEST, [
      candidate("copy-graded", { grader: "psa", grade: 10 }),
    ]);

    await runAccept(repos, REQUEST);

    expect(listMetadataByIds).not.toHaveBeenCalled();
    expect(pinCopies).toHaveBeenCalledWith(REQUEST.id, ["copy-graded"]);
  });

  it("keeps the default for a receiver accepting the giver's offer", async () => {
    const { repos, pinCopies } = acceptRepos(TRADE, [
      candidate("copy-noted", { notesPublic: "signed at worlds" }),
      candidate("copy-plain"),
    ]);

    await runAccept(repos, TRADE);

    expect(pinCopies).toHaveBeenCalledWith(TRADE.id, ["copy-plain"]);
  });
});

describe("acceptTrade with requested copies", () => {
  it("pins the copy the requester asked for over the plainest one", async () => {
    const { repos, pinCopies } = acceptRepos(
      REQUEST,
      [candidate("copy-nm"), candidate("copy-lp", { condition: "light-played" })],
      ["copy-lp"],
    );

    await runAccept(repos, REQUEST);

    expect(pinCopies).toHaveBeenCalledWith(REQUEST.id, ["copy-lp"]);
  });

  it("closes the request instead of substituting when the requested copy is gone", async () => {
    const { repos, pinCopies, markReserved, markAutoCancelled } = acceptRepos(
      REQUEST,
      [candidate("copy-graded", { grader: "psa", grade: 10 }), candidate("copy-plain")],
      ["copy-traded-away"],
    );

    await runAccept(repos, REQUEST);

    expect(pinCopies).not.toHaveBeenCalled();
    expect(markReserved).not.toHaveBeenCalled();
    expect(markAutoCancelled).toHaveBeenCalledWith(REQUEST.id);
  });

  it("409s when the giver picks a different copy than the one requested", async () => {
    const { repos, pinCopies } = acceptRepos(
      REQUEST,
      [candidate("copy-nm"), candidate("copy-lp", { condition: "light-played" })],
      ["copy-lp"],
    );

    const result = await runAccept(repos, REQUEST, ["copy-nm"]);

    expect((result as AppError).status).toBe(409);
    expect(pinCopies).not.toHaveBeenCalled();
  });

  it("accepts the giver confirming exactly the requested copy", async () => {
    const { repos, pinCopies } = acceptRepos(
      REQUEST,
      [candidate("copy-nm"), candidate("copy-lp", { condition: "light-played" })],
      ["copy-lp"],
    );

    await runAccept(repos, REQUEST, ["copy-lp"]);

    expect(pinCopies).toHaveBeenCalledWith(REQUEST.id, ["copy-lp"]);
  });
});

describe("acceptTrade with a chosen copy", () => {
  it("pins exactly the copy the giver picked, graded or not", async () => {
    const { repos, pinCopies, markReserved } = acceptRepos(REQUEST, [
      candidate("copy-graded", { grader: "psa", grade: 10 }),
      candidate("copy-plain"),
    ]);

    await runAccept(repos, REQUEST, ["copy-graded"]);

    expect(pinCopies).toHaveBeenCalledWith(REQUEST.id, ["copy-graded"]);
    expect(markReserved).toHaveBeenCalled();
  });

  it("409s when the choice has the wrong count", async () => {
    const { repos, pinCopies } = acceptRepos(REQUEST, [candidate("copy-1"), candidate("copy-2")]);

    const result = await runAccept(repos, REQUEST, ["copy-1", "copy-2"]);

    expect(result).toBeInstanceOf(AppError);
    expect((result as AppError).status).toBe(409);
    expect((result as AppError).message).toBe("Choose exactly 1 copy");
    expect(pinCopies).not.toHaveBeenCalled();
  });

  it("409s on a duplicated id", async () => {
    const twoAtATime = { ...REQUEST, quantity: 2 } as unknown as LiveCardTrade;
    const { repos, pinCopies } = acceptRepos(twoAtATime, [
      candidate("copy-1"),
      candidate("copy-2"),
      candidate("copy-3"),
    ]);

    const result = await runAccept(repos, twoAtATime, ["copy-1", "copy-1"]);

    expect((result as AppError).status).toBe(409);
    expect((result as AppError).message).toBe("Choose each copy only once");
    expect(pinCopies).not.toHaveBeenCalled();
  });

  it("409s on an id outside the trade's supply", async () => {
    const { repos, pinCopies } = acceptRepos(REQUEST, [candidate("copy-1"), candidate("copy-2")]);

    const result = await runAccept(repos, REQUEST, ["someone-elses-copy"]);

    expect((result as AppError).status).toBe(409);
    expect((result as AppError).message).toBe(
      "One of those copies is no longer available to trade",
    );
    expect(pinCopies).not.toHaveBeenCalled();
  });

  it("403s when the receiver tries to pick the giver's copies", async () => {
    const { repos, pinCopies } = acceptRepos(TRADE, [
      candidate("copy-graded", { grader: "psa", grade: 10 }),
      candidate("copy-plain"),
    ]);

    const result = await runAccept(repos, TRADE, ["copy-graded"]);

    expect((result as AppError).status).toBe(403);
    expect(pinCopies).not.toHaveBeenCalled();
  });
});

describe("listTradeCopyOptions", () => {
  it("returns the candidates in default pin order for the giver", async () => {
    const { repos } = acceptRepos(REQUEST, [
      candidate("copy-graded", { grader: "psa", grade: 10 }),
      candidate("copy-plain"),
    ]);

    const result = await listTradeCopyOptions(repos, REQUEST.id, REQUEST.giverUserId);

    expect(result.tradeId).toBe(REQUEST.id);
    expect(result.quantity).toBe(1);
    expect(result.choiceMatters).toBe(true);
    expect(result.copies.map((row) => row.id)).toEqual(["copy-plain", "copy-graded"]);
  });

  it("lists only the requested copy, flagged", async () => {
    const { repos } = acceptRepos(
      REQUEST,
      [candidate("copy-plain"), candidate("copy-lp", { condition: "light-played" })],
      ["copy-lp"],
    );

    const result = await listTradeCopyOptions(repos, REQUEST.id, REQUEST.giverUserId);

    expect(result.copies.map((row) => [row.id, row.requested])).toEqual([["copy-lp", true]]);
  });

  it("does not prompt when the candidates are identical and unrecorded", async () => {
    const { repos } = acceptRepos(REQUEST, [candidate("copy-1"), candidate("copy-2")]);

    const result = await listTradeCopyOptions(repos, REQUEST.id, REQUEST.giverUserId);

    expect(result.choiceMatters).toBe(false);
    expect(result.copies).toHaveLength(2);
  });

  it("403s for the receiver, who never sees the giver's private notes", async () => {
    const { repos } = acceptRepos(REQUEST, [candidate("copy-1")]);

    const result = await listTradeCopyOptions(repos, REQUEST.id, REQUEST.receiverUserId).catch(
      (error: unknown) => error,
    );

    expect((result as AppError).status).toBe(403);
    expect(repos.friendGroupMatches.giverPrintingSupply).not.toHaveBeenCalled();
  });

  it("409s once the trade has left pending", async () => {
    const reserved = { ...REQUEST, status: "reserved" } as unknown as LiveCardTrade;
    const { repos } = acceptRepos(reserved, [candidate("copy-1")]);

    const result = await listTradeCopyOptions(repos, reserved.id, reserved.giverUserId).catch(
      (error: unknown) => error,
    );

    expect((result as AppError).status).toBe(409);
  });
});

describe("otherCardWishDecrements", () => {
  it("spreads the received copies over each card's wishes, oldest first", () => {
    expect(
      otherCardWishDecrements(
        [
          { id: "gold-old", cardId: "gold", quantity: 1 },
          { id: "gold-new", cardId: "gold", quantity: 3 },
          { id: "brush", cardId: "brush", quantity: 5 },
        ],
        2,
      ),
    ).toEqual([
      { entryId: "gold-old", by: 1 },
      { entryId: "gold-new", by: 1 },
      { entryId: "brush", by: 2 },
    ]);
  });
});

describe("unique violations in trade writes", () => {
  const violation = (constraint: string) =>
    Object.assign(new Error("duplicate key"), { code: "23505", constraint_name: constraint });

  it.each([
    { constraint: "uq_card_trades_live", mapped: true },
    { constraint: "pk_card_trades", mapped: false },
  ])(
    "create maps $constraint only when it is the live-trade index",
    async ({ constraint, mapped }) => {
      const { repos, create } = supplyRepos({ [GROUP.id]: ["copy-1"] });
      const error = violation(constraint);
      create.mockRejectedValue(error);

      const result = await runCreate(repos, "giver", 1);

      if (mapped) {
        expect((result as AppError).status).toBe(409);
      } else {
        expect(result).toBe(error);
      }
    },
  );

  it.each([
    { constraint: "uq_card_trade_copies_copy", mapped: true },
    { constraint: "pk_card_trade_copies", mapped: false },
  ])(
    "accept maps $constraint only when another trade took the copy",
    async ({ constraint, mapped }) => {
      const { repos, pinCopies } = acceptRepos(REQUEST, [candidate("copy-plain")]);
      const error = violation(constraint);
      pinCopies.mockRejectedValue(error);

      const result = await runAccept(repos, REQUEST);

      if (mapped) {
        expect((result as AppError).status).toBe(409);
      } else {
        expect(result).toBe(error);
      }
    },
  );
});

function autoAcceptRepos(options: {
  initiator: "giver" | "receiver";
  autoAcceptOffers?: boolean;
  autoAcceptRequests?: boolean;
  incoming?: number;
}) {
  const base = supplyRepos({ [GROUP.id]: ["copy-1"] });
  const created = {
    ...TRADE,
    id: "trade-new",
    initiator: options.initiator,
    cardId: "card-1",
  } as unknown as LiveCardTrade;
  base.create.mockResolvedValue(created);
  const markAutoReserved = vi.fn(async () => 1);
  const markReserved = vi.fn(async () => 1);
  const pinCopies = vi.fn(async () => undefined);
  const incomingReads = [0, options.incoming ?? 0];
  const reservedIncomingQuantity = vi.fn(async () => incomingReads.shift() ?? 0);
  const parts = base.repos as unknown as Record<string, Record<string, unknown>>;
  parts.friendGroups!.getMembership = vi.fn(async (_groupId: string, userId: string) => ({
    userId,
    role: "member",
    isAutoAcceptingOffers: options.autoAcceptOffers ?? true,
    isAutoAcceptingRequests: options.autoAcceptRequests ?? true,
  }));
  Object.assign(parts.cardTrades!, {
    getById: vi.fn(async () => created),
    listRequestedCopyIds: vi.fn(async () => []),
    reservedIncomingQuantity,
    pinCopies,
    markAutoReserved,
    markReserved,
  });
  parts.copies = { lockByIds: vi.fn(async (ids: string[]) => ids) };
  parts.loans = { filterLoanedCopyIds: vi.fn(async () => []) };
  return { repos: base.repos, markAutoReserved, markReserved, pinCopies, reservedIncomingQuantity };
}

describe("createTrade auto-accept", () => {
  it("reserves an offer at once when the receiver accepts offers automatically", async () => {
    const { repos, markAutoReserved, markReserved, pinCopies } = autoAcceptRepos({
      initiator: "giver",
    });

    await runCreate(repos, "giver", 1);

    expect(pinCopies).toHaveBeenCalledWith("trade-new", ["copy-1"]);
    expect(markAutoReserved).toHaveBeenCalledWith("trade-new", "giver-1");
    expect(markReserved).not.toHaveBeenCalled();
  });

  it("reserves a request at once when the giver accepts requests automatically", async () => {
    const { repos, markAutoReserved, reservedIncomingQuantity } = autoAcceptRepos({
      initiator: "receiver",
    });

    await runCreate(repos, "receiver", 1);

    expect(markAutoReserved).toHaveBeenCalledWith("trade-new", "receiver-1");
    expect(reservedIncomingQuantity).toHaveBeenCalledTimes(1);
  });

  it("leaves an offer pending when the receiver answers offers by hand", async () => {
    const { repos, markAutoReserved, pinCopies } = autoAcceptRepos({
      initiator: "giver",
      autoAcceptOffers: false,
    });

    await runCreate(repos, "giver", 1);

    expect(pinCopies).not.toHaveBeenCalled();
    expect(markAutoReserved).not.toHaveBeenCalled();
  });

  it("leaves a request pending when the giver answers requests by hand", async () => {
    const { repos, markAutoReserved } = autoAcceptRepos({
      initiator: "receiver",
      autoAcceptRequests: false,
    });

    await runCreate(repos, "receiver", 1);

    expect(markAutoReserved).not.toHaveBeenCalled();
  });

  it("leaves an offer pending when offers agreed since it was created already cover the wish", async () => {
    const { repos, markAutoReserved } = autoAcceptRepos({
      initiator: "giver",
      incoming: MATCH_ROW.buyQuantity,
    });

    await runCreate(repos, "giver", 1);

    expect(markAutoReserved).not.toHaveBeenCalled();
  });

  it("still reserves an offer while the wish has room beside offers agreed since", async () => {
    const { repos, markAutoReserved } = autoAcceptRepos({
      initiator: "giver",
      incoming: MATCH_ROW.buyQuantity - 1,
    });

    await runCreate(repos, "giver", 1);

    expect(markAutoReserved).toHaveBeenCalledTimes(1);
  });
});

describe("createTrade auto-accept failures", () => {
  it("keeps the created trade and answers normally when the accept fails unexpectedly", async () => {
    const { repos, pinCopies, markAutoReserved } = autoAcceptRepos({ initiator: "giver" });
    pinCopies.mockRejectedValue(new Error("connection lost"));

    const result = await runCreate(repos, "giver", 1);

    expect(result).not.toBeInstanceOf(Error);
    expect(markAutoReserved).not.toHaveBeenCalled();
  });

  it("409s when the auto-accept finds a requested copy gone and closes the trade", async () => {
    const { repos, markAutoReserved } = autoAcceptRepos({ initiator: "receiver" });
    const markAutoCancelled = vi.fn(async () => 1);
    Object.assign((repos as unknown as Record<string, Record<string, unknown>>).cardTrades!, {
      listRequestedCopyIds: vi.fn(async () => ["copy-gone"]),
      markAutoCancelled,
    });

    const result = await runCreate(repos, "receiver", 1);

    expect(result).toBeInstanceOf(AppError);
    expect((result as AppError).status).toBe(409);
    expect(markAutoCancelled).toHaveBeenCalledWith("trade-new");
    expect(markAutoReserved).not.toHaveBeenCalled();
  });
});

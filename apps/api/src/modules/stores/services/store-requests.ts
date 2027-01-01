import type { StoreRequest, StoreRequestLine } from "@openrift/shared/contracts/store-requests";
import type { CardTradeResponse } from "@openrift/shared/types/api/card-trade";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest, conflict, forbidden, notFound } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { toCardTradeResponse } from "../../groups/lib/card-trade-presenters.js";
import {
  acceptTrade,
  applyTradeSync,
  cancelTrade,
  createStoreTrade,
  declineTrade,
  skipTradeSync,
} from "../../groups/services/card-trades.js";
import { tooFewAvailable } from "../../groups/services/trade-supply.js";
import type { StoreAccount } from "../repositories/store-accounts.js";
import type { StoreGroupRef, StoreTradeRef } from "../repositories/store-requests.js";

interface RequestStore {
  id: string;
}

async function cardIdsOfPrinting(repos: Repos, printingId: string): Promise<string[]> {
  const [printing] = await repos.lists.printingCardIds([printingId]);
  const cardIds = printing?.cardIds.toSorted() ?? [];
  if (cardIds.length === 0) {
    throw notFound("Card not found");
  }
  return cardIds;
}

async function requestForSale(
  trxRepos: Repos,
  account: StoreAccount,
  group: StoreGroupRef,
  callerUserId: string,
  line: Extract<StoreRequestLine, { list: "selling" }>,
) {
  if (account.sellingVisibility === "private") {
    throw notFound("Card not found");
  }
  const cardIds = await cardIdsOfPrinting(trxRepos, line.printingId);
  const free = await trxRepos.storeRequests.freeCopiesForSale(account, line);
  if (free.length === 0) {
    throw notFound("Card not found");
  }
  if (free.length < line.quantity) {
    throw tooFewAvailable(free.length);
  }
  const wish = await trxRepos.storeRequests.wishFor(callerUserId, line.printingId, cardIds);
  const frontCardId = await trxRepos.storeRequests.frontCardId(line.printingId);
  const trade = await createStoreTrade(trxRepos, {
    groupId: group.id,
    callerUserId,
    storeUserId: account.userId,
    role: "receiver",
    printingId: line.printingId,
    cardId: wish?.cardId ?? frontCardId ?? (cardIds[0] as string),
    quantity: line.quantity,
    wish: { entryId: wish?.id ?? null, quantity: wish?.quantity ?? line.quantity },
  });
  await trxRepos.storeRequests.setLine(trade.id, line);
  return trade;
}

async function offerToBuyer(
  trxRepos: Repos,
  account: StoreAccount,
  groups: readonly StoreGroupRef[],
  callerUserId: string,
  line: Extract<StoreRequestLine, { list: "buying" }>,
) {
  if (account.buyingVisibility === "private") {
    throw notFound("Card not found");
  }
  const wanted = await trxRepos.storeAccounts.buying(account);
  const entry = wanted.find(
    (row) => row.cardId === line.cardId && row.printingId === line.wantedPrintingId,
  );
  assertFound(entry, "Card not found");
  if (entry.printingId !== null && entry.printingId !== line.printingId) {
    throw badRequest("The store buys another version of this card");
  }
  const cardIds = await cardIdsOfPrinting(trxRepos, line.printingId);
  if (!cardIds.includes(line.cardId)) {
    throw notFound("Card not found");
  }
  let group: StoreGroupRef | undefined;
  for (const candidate of groups) {
    const supply = await trxRepos.friendGroupMatches.giverPrintingSupply({
      groupId: candidate.id,
      giverUserId: callerUserId,
      printingId: line.printingId,
    });
    if (supply.hasAny) {
      group = candidate;
      break;
    }
  }
  if (group === undefined) {
    const names = groups.map((candidate) => candidate.name).join(", ");
    throw badRequest(`Put this card on a tradelist you share with ${names} first`);
  }
  const trade = await createStoreTrade(trxRepos, {
    groupId: group.id,
    callerUserId,
    storeUserId: account.userId,
    role: "giver",
    printingId: line.printingId,
    cardId: line.cardId,
    quantity: line.quantity,
    wish: { entryId: entry.id, quantity: entry.quantity },
  });
  await trxRepos.storeRequests.setLine(trade.id, { condition: null, priceCents: entry.priceCents });
  return trade;
}

export async function sendStoreRequest(
  { repos, transact }: { repos: Repos; transact: Transact },
  request: { store: RequestStore; callerUserId: string; line: StoreRequestLine },
): Promise<CardTradeResponse> {
  const { store, callerUserId, line } = request;
  const trade = await transact(async (trxRepos) => {
    const account = await trxRepos.storeAccounts.get(store.id);
    assertFound(account, "Card not found");
    const groups = await trxRepos.storeRequests.memberGroups(store.id, callerUserId);
    const [group] = groups;
    if (group === undefined) {
      throw forbidden("Only members of the store's groups can send requests");
    }
    const staff = await trxRepos.storeRequests.staffUserIds(store.id);
    if (staff.includes(callerUserId)) {
      throw forbidden("Staff cannot send their own store a request");
    }
    return line.list === "selling"
      ? await requestForSale(trxRepos, account, group, callerUserId, line)
      : await offerToBuyer(trxRepos, account, groups, callerUserId, line);
  });
  const row = await repos.cardTrades.getDtoRowByIdForUser(trade.id, callerUserId);
  assertFound(row, "Trade not found");
  return toCardTradeResponse(row, callerUserId);
}

export type StoreRequestAction = "accept" | "decline" | "cancel" | "settle";

/** A sale is agreed with copies from the line of the list the player asked for, and no other. */
async function acceptForStore(
  trxRepos: Repos,
  inTransaction: Transact,
  account: StoreAccount,
  trade: StoreTradeRef,
): Promise<void> {
  if (trade.role === "receiver") {
    await acceptTrade(inTransaction, trade.id, account.userId);
    return;
  }
  const free = await trxRepos.storeRequests.freeCopiesForSale(account, trade.line);
  if (free.length < trade.quantity) {
    throw conflict(
      free.length === 0
        ? "The requested copies are no longer for sale. Decline this request."
        : `Only ${free.length} of the requested copies are still for sale. Decline this request.`,
    );
  }
  await acceptTrade(inTransaction, trade.id, account.userId, free.slice(0, trade.quantity));
}

/** The store's half of a handover; a bought card leaves the cards the store wants. */
async function settleForStore(
  trxRepos: Repos,
  inTransaction: Transact,
  account: StoreAccount,
  trade: StoreTradeRef,
): Promise<string> {
  if (trade.role === "giver") {
    const handedOver = await applyTradeSync(inTransaction, trade.id, account.userId);
    return handedOver.id;
  }
  const before = await trxRepos.cardTrades.getById(trade.id);
  const settled = await skipTradeSync(inTransaction, trade.id, account.userId);
  if (before !== undefined && before.receiverWishEntryId !== null) {
    await trxRepos.lists.decrementEntryQuantity(
      before.receiverWishEntryId,
      account.userId,
      settled.quantity,
    );
  }
  return settled.id;
}

/** Staff act through the store's account; the caller has checked that they manage the store. */
export async function answerStoreRequest(
  { repos, transact }: { repos: Repos; transact: Transact },
  answer: {
    account: StoreAccount;
    staffUserId: string;
    tradeId: string;
    action: StoreRequestAction;
  },
): Promise<StoreRequest> {
  const { account, staffUserId, action } = answer;
  const tradeId = await transact(async (trxRepos) => {
    await trxRepos.storeAccounts.lockStore(account.storeId);
    const trade = await trxRepos.storeRequests.tradeOfAccount(answer.tradeId, account.userId);
    assertFound(trade, "Request not found");
    if (trade.playerUserId === staffUserId) {
      throw forbidden("A colleague has to answer your own request");
    }
    const inTransaction: Transact = (run) => run(trxRepos);
    let answeredId = trade.id;
    if (action === "accept") {
      await acceptForStore(trxRepos, inTransaction, account, trade);
    } else if (action === "decline") {
      await declineTrade(inTransaction, trade.id, account.userId);
    } else if (action === "cancel") {
      await cancelTrade(inTransaction, trade.id, account.userId);
    } else {
      answeredId = await settleForStore(trxRepos, inTransaction, account, trade);
    }
    await trxRepos.storeRequests.setStaffActor(answeredId, staffUserId);
    return answeredId;
  });
  const [request] = await listStoreRequests(repos, account, [tradeId]);
  assertFound(request, "Request not found");
  return request;
}

/** The store's trades, newest change first, each with its line of the list and who last acted. */
export async function listStoreRequests(
  repos: Repos,
  account: StoreAccount,
  onlyIds?: readonly string[],
): Promise<StoreRequest[]> {
  const found =
    onlyIds === undefined
      ? await repos.cardTrades.listDtoRowsForUser(account.userId, {})
      : await Promise.all(
          onlyIds.map((id) => repos.cardTrades.getDtoRowByIdForUser(id, account.userId)),
        );
  const rows = found.filter((row) => row !== undefined);
  const details = await repos.storeRequests.details(rows.map((row) => row.id));
  const byTrade = new Map(details.map((detail) => [detail.tradeId, detail]));
  return rows.map((row) => {
    const detail = byTrade.get(row.id);
    return {
      ...toCardTradeResponse(row, account.userId),
      staffName: detail?.staffName ?? null,
      condition: detail?.condition ?? null,
      priceCents: detail?.priceCents ?? null,
    };
  });
}

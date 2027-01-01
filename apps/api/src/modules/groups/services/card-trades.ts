import { formatDay, HOUR_MS } from "@openrift/shared/format-date";
import { pluralize } from "@openrift/shared/strings";
import { tradeSettlementFingerprint } from "@openrift/shared/trade-settlement";
import type { TradeSettlementOptions } from "@openrift/shared/trade-settlement";
import type {
  CardTradeCopyOptionsResponse,
  CardTradeResponse,
  CardTradeRole,
} from "@openrift/shared/types/api/card-trade";

import type { Repos, Transact } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { AppError, badRequest, conflict, forbidden } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { isUniqueViolationOn } from "../../../lib/pg-errors.js";
import { disposeCopiesInTransaction } from "../../collections/services/copies.js";
import { logEvents } from "../../system/services/event-logger.js";
import type { TradeCopyRow } from "../lib/card-trade-presenters.js";
import {
  selectSplitPins,
  sortCopiesForPinning,
  toCardTradeCopyOptions,
  toCardTradeResponse,
} from "../lib/card-trade-presenters.js";
import { loadGroupForMember } from "../lib/group-access.js";
import type { CardTrade, LiveCardTrade } from "../repositories/card-trades-shared.js";
import type { GroupMember } from "../repositories/friend-groups-shared.js";
import { sendTradeRequestEmail } from "./trade-notifications.js";
import {
  assertSupplyAvailable,
  autoCancelUnfillablePendingTrades,
  CANCEL_WITHOUT_ASKING,
  tooFewAvailable,
} from "./trade-supply.js";

const PENDING_TTL_HOURS = 24 * 7;

export interface CreateTradeInput {
  callerUserId: string;
  groupSlug: string;
  counterpartyUserId: string;
  role: CardTradeRole;
  printingId: string;
  cardId?: string;
  quantity: number;
  copyIds?: string[];
}

function callerRole(trade: CardTrade, userId: string): CardTradeRole | null {
  if (trade.giverUserId === userId) {
    return "giver";
  }
  if (trade.receiverUserId === userId) {
    return "receiver";
  }
  return null;
}

async function reloadDto(
  repos: Repos,
  tradeId: string,
  userId: string,
): Promise<CardTradeResponse> {
  const row = await repos.cardTrades.getDtoRowByIdForUser(tradeId, userId);
  assertFound(row, "Trade not found");
  return toCardTradeResponse(row, userId);
}

/**
 * Deleting an account or friend group nulls the id it owned and cancels live
 * trades in the same trigger, so a trade missing any of the three is finished.
 */
function requireLiveTrade(trade: CardTrade): LiveCardTrade {
  const { groupId, giverUserId, receiverUserId } = trade;
  if (groupId === null) {
    throw conflict("This trade is closed: its friend group was deleted");
  }
  if (giverUserId === null || receiverUserId === null) {
    throw conflict("This trade is closed: the other party deleted their account");
  }
  return { ...trade, groupId, giverUserId, receiverUserId };
}

async function loadTradeForParty(
  repos: Repos,
  tradeId: string,
  byUserId: string,
  options?: { forUpdate?: boolean },
): Promise<{ trade: LiveCardTrade; role: CardTradeRole }> {
  const trade = await repos.cardTrades.getById(tradeId, options);
  assertFound(trade, "Trade not found");
  const role = callerRole(trade, byUserId);
  if (role === null) {
    throw forbidden("You are not a party to this trade");
  }
  return { trade: requireLiveTrade(trade), role };
}

function assertTradeStatus(trade: CardTrade, expected: CardTrade["status"], message: string): void {
  if (trade.status !== expected) {
    throw conflict(message);
  }
}

function assertRecipient(trade: CardTrade, role: CardTradeRole, action: string): void {
  if (role === trade.initiator) {
    throw forbidden(`Only the recipient can ${action} this trade`);
  }
}

async function claimGiverSyncSide(repos: Repos, tradeId: string): Promise<void> {
  if ((await repos.cardTrades.setGiverSyncApplied(tradeId)) === 0) {
    throw conflict("You've already resolved your side");
  }
}

async function claimReceiverSyncSide(repos: Repos, tradeId: string): Promise<void> {
  if ((await repos.cardTrades.setReceiverSyncApplied(tradeId)) === 0) {
    throw conflict("You've already resolved your side");
  }
}

async function assertRequestableCopies(
  repos: Repos,
  input: {
    groupId: string;
    giverUserId: string;
    printingId: string;
    quantity: number;
    role: CardTradeRole;
    copyIds: readonly string[];
  },
): Promise<void> {
  if (input.role !== "receiver") {
    throw forbidden("Only a request can ask for specific copies");
  }
  const unique = new Set(input.copyIds);
  if (unique.size !== input.copyIds.length) {
    throw badRequest("Choose each copy only once");
  }
  if (unique.size !== input.quantity) {
    const noun = pluralize(input.quantity, "copy", "copies");
    throw badRequest(`Choose exactly ${input.quantity} ${noun}`);
  }
  const { unreservedCopyIds } = await repos.friendGroupMatches.giverPrintingSupply({
    groupId: input.groupId,
    giverUserId: input.giverUserId,
    printingId: input.printingId,
  });
  const available = new Set(unreservedCopyIds);
  if (input.copyIds.some((id) => !available.has(id))) {
    throw conflict("One of those copies is no longer available to trade");
  }
}

export async function createTrade(
  { repos, transact }: { repos: Repos; transact: Transact },
  input: CreateTradeInput,
  emailDeps?: EmailDeps,
): Promise<CardTradeResponse> {
  const draft = await transact((trxRepos) => createTradeLocked(trxRepos, input));
  const created = draft.trade;
  const outcome = await autoAcceptForRecipient(transact, draft, input.callerUserId, emailDeps);
  if (outcome === "cancelled") {
    throw conflict("That card is no longer available to trade");
  }
  // Best-effort (the helper swallows its own errors) so a mail failure can
  // never fail the trade — the bell stays the source of truth.
  if (emailDeps !== undefined) {
    await sendTradeRequestEmail(repos, created, outcome === "reserved", emailDeps);
  }
  return reloadDto(repos, created.id, input.callerUserId);
}

interface TradeDraft {
  trade: LiveCardTrade;
  recipient: GroupMember;
  demandQuantity: number;
  incomingAtCreate: number;
}

/**
 * Runs after the create has committed: accepting under the supply lock would deadlock with a
 * resize of another pending trade. Any failure leaves the committed trade pending.
 */
async function autoAcceptForRecipient(
  transact: Transact,
  draft: TradeDraft,
  initiatorUserId: string,
  emailDeps?: EmailDeps,
): Promise<"reserved" | "pending" | "cancelled"> {
  const { trade, recipient, demandQuantity, incomingAtCreate } = draft;
  const enabled =
    trade.initiator === "receiver"
      ? recipient.isAutoAcceptingRequests
      : recipient.isAutoAcceptingOffers;
  if (!enabled) {
    return "pending";
  }
  try {
    return await transact(async (trxRepos) => {
      await trxRepos.cardTrades.lockIncoming(trade.receiverUserId);
      // `demandQuantity` was read net of `incomingAtCreate`. Copies agreed since then, from
      // other members' offers, must still fit beside this one.
      if (trade.initiator === "giver") {
        const incoming = await trxRepos.cardTrades.reservedIncomingQuantity(
          trade.receiverUserId,
          trade.cardId,
        );
        if (Math.max(0, incoming - incomingAtCreate) + trade.quantity > demandQuantity) {
          return "pending";
        }
      }
      const outcome = await acceptLocked(trxRepos, trade.id, recipient.userId, {
        autoFor: initiatorUserId,
      });
      return typeof outcome === "object" ? "pending" : outcome;
    });
  } catch (error) {
    if (!(error instanceof AppError && error.status === 409)) {
      emailDeps?.log.error({ err: error, tradeId: trade.id }, "Auto-accepting a trade failed");
    }
    return "pending";
  }
}

async function createTradeLocked(repos: Repos, input: CreateTradeInput): Promise<TradeDraft> {
  const {
    callerUserId,
    groupSlug,
    counterpartyUserId,
    role,
    printingId,
    cardId,
    quantity,
    copyIds,
  } = input;

  if (counterpartyUserId === callerUserId) {
    throw badRequest("You cannot trade with yourself");
  }

  const { group } = await loadGroupForMember(repos, groupSlug, callerUserId);
  const counterpartyMembership = await repos.friendGroups.getMembership(
    group.id,
    counterpartyUserId,
  );
  assertFound(counterpartyMembership, "Counterparty is not a member of this group");

  const giverUserId = role === "giver" ? callerUserId : counterpartyUserId;
  const receiverUserId = role === "giver" ? counterpartyUserId : callerUserId;
  // Taken before the match read: its demand is net of the trades agreed so far.
  await repos.cardTrades.lockIncoming(receiverUserId);

  const matchRows =
    role === "receiver"
      ? await repos.friendGroupMatches.othersHaveYourWants({
          groupId: group.id,
          viewerUserId: callerUserId,
          counterpartyUserId,
        })
      : await repos.friendGroupMatches.othersWantYourHaves({
          groupId: group.id,
          viewerUserId: callerUserId,
          counterpartyUserId,
        });
  // A double-sided printing can match a wish for each of its cards; `cardId` picks the one asked
  // for, and a printing wish matches through side 1's card.
  const onPrinting = matchRows.filter((row) => row.printingId === printingId);
  const primaryMatch = onPrinting.find((row) => row.cardId === cardId) ?? onPrinting[0];
  if (!primaryMatch) {
    throw conflict("That card is no longer available to trade");
  }
  await repos.cardTrades.lockSupply(group.id, giverUserId, printingId);
  const trade = await createCheckedTrade(repos, {
    groupId: group.id,
    callerUserId,
    giverUserId,
    receiverUserId,
    role,
    printingId,
    quantity,
    copyIds,
    primaryMatch,
  });
  return {
    trade,
    recipient: counterpartyMembership,
    demandQuantity: primaryMatch.buyQuantity,
    incomingAtCreate: await repos.cardTrades.reservedIncomingQuantity(receiverUserId, trade.cardId),
  };
}

async function createCheckedTrade(
  repos: Repos,
  args: {
    groupId: string;
    callerUserId: string;
    giverUserId: string;
    receiverUserId: string;
    role: CardTradeRole;
    printingId: string;
    quantity: number;
    copyIds: string[] | undefined;
    primaryMatch: { cardId: string; buyEntryId: string | null; buyQuantity: number };
  },
): Promise<LiveCardTrade> {
  const {
    groupId,
    callerUserId,
    giverUserId,
    receiverUserId,
    role,
    printingId,
    quantity,
    copyIds,
  } = args;
  const { primaryMatch } = args;
  const { buyEntryId: receiverWishEntryId, buyQuantity: demandQuantity } = primaryMatch;

  // Must run before the supply check: its own pending offer holds the copy,
  // which would pass the supply check and mask this one.
  const existing = await repos.cardTrades.getLiveTrade(
    groupId,
    giverUserId,
    receiverUserId,
    printingId,
  );
  if (existing !== undefined) {
    throw conflict("A live trade for this card already exists");
  }

  await assertSupplyAvailable(repos, groupId, giverUserId, printingId, quantity);
  // Never trade more than the wanting side wants — over-trading would
  // over-credit copies and drive the wishlist negative on sync.
  const raisesWish = role === "receiver" && receiverWishEntryId !== null;
  if (quantity > demandQuantity && !raisesWish) {
    throw badRequest(
      role === "giver"
        ? `They only want ${demandQuantity} of this card`
        : `You only want ${demandQuantity} of this card`,
    );
  }

  if (copyIds !== undefined) {
    await assertRequestableCopies(repos, {
      groupId,
      giverUserId,
      printingId,
      quantity,
      role,
      copyIds,
    });
  }

  const expiresAt = new Date(Date.now() + PENDING_TTL_HOURS * HOUR_MS);
  let created: LiveCardTrade;
  try {
    created = await repos.cardTrades.create({
      groupId,
      giverUserId,
      receiverUserId,
      initiator: role,
      printingId,
      cardId: primaryMatch.cardId,
      quantity,
      receiverWishEntryId,
      lastActorUserId: callerUserId,
      expiresAt,
    });
  } catch (error) {
    if (isUniqueViolationOn(error, "uq_card_trades_live")) {
      throw conflict("A live trade for this card already exists");
    }
    throw error;
  }

  if (copyIds !== undefined) {
    await repos.cardTrades.setRequestedCopies(created.id, copyIds);
  }
  if (role === "receiver" && receiverWishEntryId !== null && quantity > demandQuantity) {
    await repos.lists.raiseEntryQuantityTo(receiverWishEntryId, receiverUserId, quantity);
  }
  return created;
}

export interface StoreTradeInput {
  groupId: string;
  callerUserId: string;
  storeUserId: string;
  role: CardTradeRole;
  printingId: string;
  cardId: string;
  quantity: number;
  copyIds?: string[];
  wish: { entryId: string | null; quantity: number };
}

/**
 * A trade between a member and the store that runs the group. The store is no member and has
 * no match rows, so the caller has checked its list. Never accepted automatically.
 */
export async function createStoreTrade(
  trxRepos: Repos,
  input: StoreTradeInput,
): Promise<LiveCardTrade> {
  const { groupId, callerUserId, storeUserId, role, printingId, quantity, copyIds } = input;
  const giverUserId = role === "giver" ? callerUserId : storeUserId;
  const receiverUserId = role === "giver" ? storeUserId : callerUserId;
  await trxRepos.cardTrades.lockIncoming(receiverUserId);
  await trxRepos.cardTrades.lockSupply(groupId, giverUserId, printingId);
  return await createCheckedTrade(trxRepos, {
    groupId,
    callerUserId,
    giverUserId,
    receiverUserId,
    role,
    printingId,
    quantity,
    copyIds,
    primaryMatch: {
      cardId: input.cardId,
      buyEntryId: input.wish.entryId,
      buyQuantity: input.wish.quantity,
    },
  });
}

/**
 * Without an explicit pick the plainest copies go first. A pick is honoured
 * only once every id is confirmed to be in `availableCopyIds`.
 */
async function resolvePinnedCopyIds(
  trxRepos: Repos,
  trade: LiveCardTrade,
  role: CardTradeRole,
  availableCopyIds: string[],
  requestedCopyIds: readonly string[],
  chosenCopyIds?: string[],
): Promise<string[]> {
  if (requestedCopyIds.length > 0) {
    const requested = new Set(requestedCopyIds);
    if (
      chosenCopyIds !== undefined &&
      (chosenCopyIds.length !== requested.size || chosenCopyIds.some((id) => !requested.has(id)))
    ) {
      throw conflict("This request names its copies: accept or decline them");
    }
    return [...requestedCopyIds];
  }
  if (chosenCopyIds === undefined) {
    if (availableCopyIds.length === trade.quantity) {
      return availableCopyIds;
    }
    const rows = await trxRepos.copies.listMetadataByIds(availableCopyIds);
    const ordered = sortCopiesForPinning(rows).map((row) => row.id);
    // An id with no metadata row cannot happen under the lock. If it ever did,
    // dropping it would silently shrink the pin, so append it instead.
    const seen = new Set(ordered);
    return [...ordered, ...availableCopyIds.filter((id) => !seen.has(id))].slice(0, trade.quantity);
  }

  if (role !== "giver") {
    throw forbidden("Only the giver can choose which copies to promise");
  }
  const unique = new Set(chosenCopyIds);
  if (unique.size !== chosenCopyIds.length) {
    throw conflict("Choose each copy only once");
  }
  if (unique.size !== trade.quantity) {
    const noun = pluralize(trade.quantity, "copy", "copies");
    throw conflict(`Choose exactly ${trade.quantity} ${noun}`);
  }
  const available = new Set(availableCopyIds);
  if (chosenCopyIds.some((id) => !available.has(id))) {
    throw conflict("One of those copies is no longer available to trade");
  }
  return chosenCopyIds;
}

/**
 * Deliberately wider than the accept path's candidate set: this one runs
 * after the cards changed hands and records a copy the group never saw.
 */
async function listSettleCandidateCopies(
  repos: Repos,
  trade: LiveCardTrade,
  pinnedCopyIds: readonly string[],
): Promise<TradeCopyRow[]> {
  // Sequential: transaction-bound repos share one connection.
  const pinned = await repos.copies.listMetadataByIds(pinnedCopyIds);
  const free = await repos.copies.listFreePersonalMetadataForPrinting(
    trade.giverUserId,
    trade.printingId,
  );
  return [...pinned, ...free];
}

/** Giver-only because the rows carry the owner's private notes. */
export async function listTradeCopyOptions(
  repos: Repos,
  tradeId: string,
  byUserId: string,
): Promise<CardTradeCopyOptionsResponse> {
  const { trade, role } = await loadTradeForParty(repos, tradeId, byUserId);
  if (role !== "giver") {
    throw forbidden("Only the giver can see the copies behind this trade");
  }

  if (trade.status === "pending") {
    const { unreservedCopyIds } = await repos.friendGroupMatches.giverPrintingSupply({
      groupId: trade.groupId,
      giverUserId: trade.giverUserId,
      printingId: trade.printingId,
    });
    const copies = await repos.copies.listMetadataByIds(unreservedCopyIds);
    const requestedCopyIds = await repos.cardTrades.listRequestedCopyIds(trade.id);
    return toCardTradeCopyOptions({
      tradeId: trade.id,
      quantity: trade.quantity,
      copies,
      requestedCopyIds,
    });
  }

  assertGiverUnsettled(trade);
  const pinnedCopyIds = await repos.cardTrades.listReservedCopyIds(tradeId);
  const copies = await listSettleCandidateCopies(repos, trade, pinnedCopyIds);
  return toCardTradeCopyOptions({
    tradeId: trade.id,
    quantity: trade.quantity,
    copies,
    pinnedCopyIds,
  });
}

type AcceptOutcome = "reserved" | "cancelled" | { available: number };

/**
 * `autoFor` names the initiator when the recipient's group setting accepts for them. A shortfall
 * found before any pin is returned, so an auto-accept can leave the trade pending.
 */
async function acceptLocked(
  trxRepos: Repos,
  tradeId: string,
  byUserId: string,
  options: { chosenCopyIds?: string[]; autoFor?: string } = {},
): Promise<AcceptOutcome> {
  // Read unlocked first: the incoming lock always precedes the row lock.
  const unlocked = await trxRepos.cardTrades.getById(tradeId);
  assertFound(unlocked, "Trade not found");
  if (unlocked.receiverUserId !== null) {
    await trxRepos.cardTrades.lockIncoming(unlocked.receiverUserId);
  }
  const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId, {
    forUpdate: true,
  });
  assertTradeStatus(trade, "pending", "This trade is no longer pending");
  assertRecipient(trade, role, "accept");

  // Pending offers are not netted out here, unlike in createTrade: this
  // trade's own offer must not block the accept that reserves it.
  const { unreservedCopyIds: copyIds, hasAny } =
    await trxRepos.friendGroupMatches.giverPrintingSupply({
      groupId: trade.groupId,
      giverUserId: trade.giverUserId,
      printingId: trade.printingId,
    });
  if (copyIds.length < trade.quantity) {
    // Exhausted-by-reservation stays pending; a vanished basis
    // (the giver deleted/unshared the copies) auto-cancels instead.
    if (hasAny) {
      return { available: copyIds.length };
    }
    await trxRepos.cardTrades.deleteCopiesForTrade(tradeId); // no-op while pending
    await trxRepos.cardTrades.markAutoCancelled(tradeId);
    await autoCancelUnfillablePendingTrades(trxRepos, trade.giverUserId, trade.printingId);
    return "cancelled";
  }

  // Lock before pinning so a concurrent dispose serializes against this
  // accept; a dispose in the gap leaves fewer survivors.
  const surviving = new Set(await trxRepos.copies.lockByIds(copyIds));
  const lockedCopyIds = copyIds.filter((id) => surviving.has(id));
  if (lockedCopyIds.length < trade.quantity) {
    return { available: lockedCopyIds.length };
  }

  // Reservations and loan pins live in separate tables, so the lock above
  // can't catch a createLoan racing into the gap before it; re-check here.
  const claimedByLoan = new Set(await trxRepos.loans.filterLoanedCopyIds(lockedCopyIds));
  const availableCopyIds = lockedCopyIds.filter((id) => !claimedByLoan.has(id));
  if (availableCopyIds.length < trade.quantity) {
    return { available: availableCopyIds.length };
  }

  const requestedCopyIds = await trxRepos.cardTrades.listRequestedCopyIds(tradeId);
  if (requestedCopyIds.some((id) => !availableCopyIds.includes(id))) {
    await trxRepos.cardTrades.markAutoCancelled(tradeId);
    return "cancelled";
  }
  const pinnedCopyIds = await resolvePinnedCopyIds(
    trxRepos,
    trade,
    role,
    availableCopyIds,
    requestedCopyIds,
    options.chosenCopyIds,
  );
  try {
    await trxRepos.cardTrades.pinCopies(tradeId, pinnedCopyIds);
  } catch (error) {
    // A concurrent accept claimed one of these copies first.
    if (isUniqueViolationOn(error, "uq_card_trade_copies_copy")) {
      throw tooFewAvailable(Math.max(0, availableCopyIds.length - 1));
    }
    throw error;
  }
  const reserved =
    options.autoFor === undefined
      ? await trxRepos.cardTrades.markReserved(tradeId, byUserId)
      : await trxRepos.cardTrades.markAutoReserved(tradeId, options.autoFor);
  if (reserved === 0) {
    // A concurrent decline/cancel moved it out of `pending` after we pinned.
    throw conflict("This trade is no longer pending");
  }
  // The pins may have made the giver's other pending trades unfillable.
  await autoCancelUnfillablePendingTrades(trxRepos, trade.giverUserId, trade.printingId);
  return "reserved";
}

export function acceptTrade(
  transact: Transact,
  tradeId: string,
  byUserId: string,
  chosenCopyIds?: string[],
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    const outcome = await acceptLocked(trxRepos, tradeId, byUserId, { chosenCopyIds });
    if (typeof outcome === "object") {
      throw tooFewAvailable(outcome.available);
    }
    return reloadDto(trxRepos, tradeId, byUserId);
  });
}

export function declineTrade(
  transact: Transact,
  tradeId: string,
  byUserId: string,
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId);
    assertTradeStatus(trade, "pending", "This trade is no longer pending");
    assertRecipient(trade, role, "decline");
    const declined = await trxRepos.cardTrades.markDeclined(tradeId, byUserId);
    if (declined === 0) {
      throw conflict("This trade is no longer pending");
    }
    return reloadDto(trxRepos, tradeId, byUserId);
  });
}

export function cancelTrade(
  transact: Transact,
  tradeId: string,
  byUserId: string,
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId, {
      forUpdate: true,
    });
    if (trade.status === "pending") {
      if (role !== trade.initiator) {
        throw forbidden("Only the initiator can cancel a pending trade");
      }
    } else if (trade.status !== "reserved") {
      throw conflict("This trade can no longer be cancelled");
    } else if (trade.giverSyncAppliedAt !== null || trade.receiverSyncAppliedAt !== null) {
      // The giver's settle hard-deletes the copy rows, so cancelling here
      // can't restore them.
      throw conflict(
        "Someone has already settled their side of this trade, so it can no longer be cancelled",
      );
    }
    // Transition first (guarded), so a lost race against complete or another
    // cancel does not delete copies it didn't transition.
    const cancelled = await trxRepos.cardTrades.markCancelled(tradeId, byUserId);
    if (cancelled === 0) {
      throw conflict("This trade can no longer be cancelled");
    }
    await trxRepos.cardTrades.deleteCopiesForTrade(tradeId); // no-op while pending
    return reloadDto(trxRepos, tradeId, byUserId);
  });
}

/**
 * An offer never grows past the receiver's demand, as at creation. Only an increase is checked:
 * the match view drops the giver's copies this offer already claims, so a shrink can find no row.
 */
async function assertWithinOfferDemand(
  repos: Repos,
  trade: LiveCardTrade,
  quantity: number,
): Promise<void> {
  const matchRows = await repos.friendGroupMatches.othersWantYourHaves({
    groupId: trade.groupId,
    viewerUserId: trade.giverUserId,
    counterpartyUserId: trade.receiverUserId,
  });
  const onPrinting = matchRows.filter((row) => row.printingId === trade.printingId);
  const match =
    onPrinting.find((row) => row.buyEntryId === trade.receiverWishEntryId) ??
    onPrinting.find((row) => row.cardId === trade.cardId);
  if (!match) {
    throw conflict("They no longer want more of this card");
  }
  if (quantity > match.buyQuantity) {
    throw badRequest(`They only want ${match.buyQuantity} of this card`);
  }
}

/** `uq_card_trades_live` forbids two live trades per printing; this bumps the existing one. */
export function setTradeQuantity(
  transact: Transact,
  tradeId: string,
  byUserId: string,
  quantity: number,
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    if (quantity < 1) {
      throw badRequest("Quantity must be at least 1");
    }
    const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId, {
      forUpdate: true,
    });
    assertTradeStatus(trade, "pending", "This request can no longer be changed");
    if (role !== trade.initiator) {
      throw forbidden("Only the initiator can change this request");
    }
    if (
      (await trxRepos.users.isStoreAccount(trade.giverUserId)) ||
      (await trxRepos.users.isStoreAccount(trade.receiverUserId))
    ) {
      throw conflict("Cancel this request and send a new one to change it");
    }

    await trxRepos.cardTrades.lockSupply(trade.groupId, trade.giverUserId, trade.printingId);
    await assertSupplyAvailable(
      trxRepos,
      trade.groupId,
      trade.giverUserId,
      trade.printingId,
      quantity,
      trade.id,
    );

    if (trade.initiator === "giver") {
      if (quantity > trade.quantity) {
        await assertWithinOfferDemand(trxRepos, trade, quantity);
      }
    } else if (trade.receiverWishEntryId !== null) {
      // Keep the receiver's wish entry >= the request, or trade-sync's decrement
      // by the trade quantity would go negative.
      await trxRepos.lists.raiseEntryQuantityTo(
        trade.receiverWishEntryId,
        trade.receiverUserId,
        quantity,
      );
    }

    const updated = await trxRepos.cardTrades.setPendingQuantity(tradeId, byUserId, quantity);
    if (updated === 0) {
      throw conflict("This request can no longer be changed");
    }
    if (quantity !== trade.quantity) {
      await trxRepos.cardTrades.setRequestedCopies(tradeId, []);
    }
    return reloadDto(trxRepos, tradeId, byUserId);
  });
}

function assertSettleable(trade: LiveCardTrade): void {
  if (trade.status !== "reserved") {
    throw conflict("This trade is no longer open to settle");
  }
}

function assertGiverUnsettled(trade: LiveCardTrade): void {
  assertSettleable(trade);
  if (trade.giverSyncAppliedAt !== null) {
    throw conflict("You have already settled your half");
  }
}

/** Written into the receiver's free-text private note; the app never reads it back. */
async function tradeProvenanceNote(trxRepos: Repos, trade: LiveCardTrade): Promise<string | null> {
  const giver = await trxRepos.users.getById(trade.giverUserId);
  const name = giver?.name ?? trade.giverName;
  return name === null || name === undefined || name === ""
    ? null
    : `Traded from ${name} on ${formatDay(new Date())}`;
}

/** Each card's wishes, oldest first, absorb up to `quantity` copies between them. */
export function otherCardWishDecrements(
  entries: readonly { id: string; cardId: string; quantity: number }[],
  quantity: number,
): { entryId: string; by: number }[] {
  const remainingByCard = new Map<string, number>();
  const decrements: { entryId: string; by: number }[] = [];
  for (const entry of entries) {
    const remaining = remainingByCard.get(entry.cardId) ?? quantity;
    const by = Math.min(remaining, entry.quantity);
    if (by > 0) {
      decrements.push({ entryId: entry.id, by });
    }
    remainingByCard.set(entry.cardId, remaining - by);
  }
  return decrements;
}

async function applyReceiverSync(
  trxRepos: Repos,
  trade: LiveCardTrade,
  targetCollectionId?: string,
): Promise<void> {
  let collectionId: string;
  if (targetCollectionId === undefined) {
    collectionId = await trxRepos.collections.ensureInbox(trade.receiverUserId);
  } else {
    const writable = await trxRepos.collections.filterAccessibleByViewer(
      [targetCollectionId],
      trade.receiverUserId,
    );
    if (writable.length !== 1) {
      throw forbidden("That collection is not writable by you");
    }
    collectionId = targetCollectionId;
  }

  const notesPrivate = await tradeProvenanceNote(trxRepos, trade);
  // Copies have no owner column — ownership derives from the collection; the
  // event below still records receiverUserId as the actor.
  const copyValues = Array.from({ length: trade.quantity }, () => ({
    printingId: trade.printingId,
    collectionId,
    notesPrivate,
  }));
  const copyRows = await trxRepos.copies.insertBatch(copyValues);

  const collectionMeta = await trxRepos.collections.listIdAndNameByIds([collectionId]);
  const collectionName = collectionMeta[0]?.name ?? null;
  await logEvents(
    trxRepos,
    copyRows.map((row) => ({
      userId: trade.receiverUserId,
      action: "added" as const,
      printingId: row.printingId,
      copyId: row.id,
      toCollectionId: row.collectionId,
      toCollectionName: collectionName,
    })),
  );

  // Atomic decrement so a concurrent wishlist edit isn't clobbered; the repo
  // deletes the entry at zero, and a deleted entry is a no-op here.
  if (trade.receiverWishEntryId !== null) {
    // A double-sided copy also fills the receiver's wish for its other card.
    const others = await trxRepos.lists.otherCardWishesForPrinting({
      userId: trade.receiverUserId,
      groupId: trade.groupId,
      printingId: trade.printingId,
      entryId: trade.receiverWishEntryId,
    });
    for (const { entryId, by } of otherCardWishDecrements(others, trade.quantity)) {
      await trxRepos.lists.decrementEntryQuantity(entryId, trade.receiverUserId, by);
    }
    await trxRepos.lists.decrementEntryQuantity(
      trade.receiverWishEntryId,
      trade.receiverUserId,
      trade.quantity,
    );
  }
}

/**
 * Safe to substitute copies here: these rows are hard-deleted, not promised,
 * so the swap-in need not have been visible to the group.
 */
async function resolveSettleCopyIds(
  trxRepos: Repos,
  trade: LiveCardTrade,
  quantity: number,
  pinnedCopyIds: string[],
  chosenCopyIds: string[],
): Promise<string[]> {
  const unique = new Set(chosenCopyIds);
  if (unique.size !== chosenCopyIds.length) {
    throw conflict("Choose each copy only once");
  }
  if (unique.size !== quantity) {
    const noun = pluralize(quantity, "copy", "copies");
    throw conflict(`Choose exactly ${quantity} ${noun}`);
  }

  // Lock only the chosen rows, so a concurrent accept or dispose serializes
  // against this settle without taking rows it never touches.
  const locked = new Set(await trxRepos.copies.lockByIds(chosenCopyIds));
  const candidates = await listSettleCandidateCopies(trxRepos, trade, pinnedCopyIds);
  const allowed = new Set(candidates.map((copy) => copy.id));
  if (chosenCopyIds.some((id) => !locked.has(id) || !allowed.has(id))) {
    throw conflict("One of those copies is no longer available");
  }
  return chosenCopyIds;
}

/** The new row is born settled on the caller's side, keeping it outside `uq_card_trades_live`. */
async function splitTradeForSettle(
  trxRepos: Repos,
  trade: LiveCardTrade,
  role: CardTradeRole,
  byUserId: string,
  quantity: number,
  disposingCopyIds?: string[],
): Promise<LiveCardTrade> {
  if ((await trxRepos.cardTrades.reserveQuantityForSplit(trade.id, quantity, role)) === 0) {
    throw conflict("You've already resolved your side");
  }
  const split = await trxRepos.cardTrades.createSettledSplit({
    from: trade,
    quantity,
    role,
    lastActorUserId: byUserId,
  });

  // Empty once the giver has settled and released the pins — the normal shape
  // of a receiver splitting after the fact.
  const pinnedCopyIds = await trxRepos.cardTrades.listReservedCopyIds(trade.id);
  if (pinnedCopyIds.length > 0) {
    const pinned = await trxRepos.copies.listMetadataByIds(pinnedCopyIds);
    const plainestFirst = sortCopiesForPinning(pinned).map((copy) => copy.id);
    const moving = selectSplitPins(plainestFirst, quantity, disposingCopyIds);
    await trxRepos.cardTrades.reassignCopies(trade.id, split.id, moving);
  }
  return split;
}

/**
 * A full settle claims its side with a guarded UPDATE; a split's row is born
 * settled and leans on the guarded decrement instead.
 */
async function claimSettleTarget(
  trxRepos: Repos,
  trade: LiveCardTrade,
  role: CardTradeRole,
  byUserId: string,
  quantity: number | undefined,
  disposingCopyIds?: string[],
): Promise<LiveCardTrade> {
  const settling = quantity ?? trade.quantity;
  if (settling > trade.quantity) {
    const noun = pluralize(trade.quantity, "copy", "copies");
    throw conflict(`This trade is down to ${trade.quantity} ${noun}`);
  }
  if (settling === trade.quantity) {
    const claimSide = role === "giver" ? claimGiverSyncSide : claimReceiverSyncSide;
    await claimSide(trxRepos, trade.id);
    return trade;
  }
  return splitTradeForSettle(trxRepos, trade, role, byUserId, settling, disposingCopyIds);
}

async function replaySettlement(
  repos: Repos,
  tradeId: string,
  userId: string,
  fingerprint: string,
  requestId?: string,
): Promise<CardTradeResponse | undefined> {
  if (requestId === undefined) {
    return undefined;
  }
  const previous = await repos.cardTrades.getSettlementRequest(tradeId, userId, requestId);
  if (previous === undefined) {
    return undefined;
  }
  if (previous.fingerprint !== fingerprint) {
    throw conflict("This settlement request was already used with different details");
  }
  return reloadDto(repos, previous.settledTradeId, userId);
}

async function recordSettlement(
  repos: Repos,
  tradeId: string,
  userId: string,
  settledTradeId: string,
  fingerprint: string,
  requestId?: string,
): Promise<void> {
  if (requestId !== undefined) {
    await repos.cardTrades.recordSettlementRequest({
      tradeId,
      userId,
      settledTradeId,
      fingerprint,
      requestId,
    });
  }
}

/** A partial settle returns the split half, not the remainder. */
export function applyTradeSync(
  transact: Transact,
  tradeId: string,
  byUserId: string,
  options: TradeSettlementOptions & { requestId?: string } = {},
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    // Hold the trade row through settlement so splits cannot change its quantity or pins mid-flight.
    const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId, {
      forUpdate: true,
    });
    const fingerprint = tradeSettlementFingerprint("apply", options);
    const replay = await replaySettlement(
      trxRepos,
      tradeId,
      byUserId,
      fingerprint,
      options.requestId,
    );
    if (replay !== undefined) {
      return replay;
    }
    assertSettleable(trade);
    if (options.copyIds !== undefined && role !== "giver") {
      throw forbidden("Only the giver can choose which copies to log");
    }

    let settledId: string;
    if (role === "giver") {
      // Read before the claim, since a split needs to know which pins it
      // covers; the claim below is still what makes the dispose run once.
      const pinnedCopyIds = await trxRepos.cardTrades.listReservedCopyIds(tradeId);
      const chosenCopyIds =
        options.copyIds === undefined
          ? undefined
          : await resolveSettleCopyIds(
              trxRepos,
              trade,
              options.quantity ?? trade.quantity,
              pinnedCopyIds,
              options.copyIds,
            );
      const target = await claimSettleTarget(
        trxRepos,
        trade,
        role,
        byUserId,
        options.quantity,
        chosenCopyIds,
      );
      settledId = target.id;
      // Without a choice the pins are what goes; a split moved some of them,
      // so re-read.
      const copyIds =
        chosenCopyIds ??
        (target.id === tradeId
          ? pinnedCopyIds
          : await trxRepos.cardTrades.listReservedCopyIds(target.id));
      // Release first so the dispose guard passes, then dispose through the
      // shared service body so the `removed` event and sweep still happen.
      await trxRepos.cardTrades.deleteCopiesForTrade(target.id);
      if (copyIds.length > 0) {
        await disposeCopiesInTransaction(
          trxRepos,
          trade.giverUserId,
          copyIds,
          CANCEL_WITHOUT_ASKING,
          { skipReservationGuard: true },
        );
      }
    } else {
      // Claim first, so a concurrent double-apply cannot add the copies
      // twice or double-decrement the wish.
      const target = await claimSettleTarget(trxRepos, trade, role, byUserId, options.quantity);
      settledId = target.id;
      await applyReceiverSync(trxRepos, target, options.targetCollectionId);
    }

    await trxRepos.cardTrades.markCompletedWhenBothSettled(settledId, byUserId);
    await recordSettlement(trxRepos, tradeId, byUserId, settledId, fingerprint, options.requestId);
    return reloadDto(trxRepos, settledId, byUserId);
  });
}

export function skipTradeSync(
  transact: Transact,
  tradeId: string,
  byUserId: string,
  options: { quantity?: number; requestId?: string } = {},
): Promise<CardTradeResponse> {
  return transact(async (trxRepos) => {
    const { trade, role } = await loadTradeForParty(trxRepos, tradeId, byUserId, {
      forUpdate: true,
    });
    const fingerprint = tradeSettlementFingerprint("skip", options);
    const replay = await replaySettlement(
      trxRepos,
      tradeId,
      byUserId,
      fingerprint,
      options.requestId,
    );
    if (replay !== undefined) {
      return replay;
    }
    assertSettleable(trade);

    const target = await claimSettleTarget(trxRepos, trade, role, byUserId, options.quantity);
    if (role === "giver") {
      // The copy physically left; release the claim so the stale copy reappears
      // as available until the giver fixes their data manually.
      await trxRepos.cardTrades.deleteCopiesForTrade(target.id);
    }

    await trxRepos.cardTrades.markCompletedWhenBothSettled(target.id, byUserId);
    await recordSettlement(trxRepos, tradeId, byUserId, target.id, fingerprint, options.requestId);
    return reloadDto(trxRepos, target.id, byUserId);
  });
}

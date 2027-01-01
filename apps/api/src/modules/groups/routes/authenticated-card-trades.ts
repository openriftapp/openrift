import { cardTradesContract } from "@openrift/shared/contracts/card-trades";
import type {
  CardTradeCopyOptionsResponse,
  CardTradeListResponse,
  CardTradeLiveByPrintingResponse,
  CardTradeResponse,
  CardTradeSheetResponse,
  TradeSuggestionDismissalListResponse,
} from "@openrift/shared/types/api/card-trade";
import { implement } from "@orpc/server";

import { badRequest } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { isForeignKeyViolation } from "../../../lib/pg-errors.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import {
  toCardTradeCounterparty,
  toCardTradeLiveByPrinting,
  toCardTradeResponse,
  toCardTradeSheetRows,
} from "../lib/card-trade-presenters.js";
import {
  acceptTrade,
  applyTradeSync,
  cancelTrade,
  declineTrade,
  listTradeCopyOptions,
  setTradeQuantity,
  skipTradeSync,
} from "../services/card-trades.js";

const os = implement(cardTradesContract).$context<ApiContext>().use(requireAuthedUser);

/**
 * Authenticated card-trades contract (mounted at `/api/v1/trades`). The trade
 * services throw `AppError` for state failures, which are mapped by the
 * handler's appErrorInterceptor.
 */
export const cardTradesRouter = {
  create: os.create.handler(({ input, context }): Promise<CardTradeResponse> => {
    const { createTrade } = context.services;
    return createTrade(
      { repos: context.repos, transact: context.transact },
      {
        callerUserId: context.userId,
        groupSlug: input.groupSlug,
        counterpartyUserId: input.counterpartyUserId,
        role: input.role,
        printingId: input.printingId,
        cardId: input.cardId,
        quantity: input.quantity,
        copyIds: input.copyIds,
      },
    );
  }),

  list: os.list.handler(async ({ input, context }): Promise<CardTradeListResponse> => {
    const { cardTrades } = context.repos;
    const rows = await cardTrades.listDtoRowsForUser(context.userId, {
      groupId: input.groupId,
      status: input.status,
    });
    return { items: rows.map((row) => toCardTradeResponse(row, context.userId)) };
  }),

  liveByPrinting: os.liveByPrinting.handler(
    async ({ context }): Promise<CardTradeLiveByPrintingResponse> => {
      const { cardTrades } = context.repos;
      const rows = await cardTrades.liveAnnotationsForUser(context.userId);
      return toCardTradeLiveByPrinting(rows);
    },
  ),

  markAgreedSeen: os.markAgreedSeen.handler(async ({ input, context }): Promise<void> => {
    await context.repos.cardTrades.markRecipientSeen(context.userId, input.counterpartyUserId);
  }),

  dismissals: os.dismissals.handler(
    async ({ context }): Promise<TradeSuggestionDismissalListResponse> => {
      const { tradeSuggestionDismissals } = context.repos;
      return { items: await tradeSuggestionDismissals.listForUser(context.userId) };
    },
  ),

  dismiss: os.dismiss.handler(async ({ input, context }): Promise<void> => {
    const { tradeSuggestionDismissals } = context.repos;
    try {
      await tradeSuggestionDismissals.add(context.userId, input);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw badRequest("Unknown member or printing");
      }
      throw error;
    }
  }),

  restoreDismissal: os.restoreDismissal.handler(async ({ input, context }): Promise<void> => {
    const { tradeSuggestionDismissals } = context.repos;
    await tradeSuggestionDismissals.remove(context.userId, input);
  }),

  withUser: os.withUser.handler(async ({ input, context }): Promise<CardTradeSheetResponse> => {
    const viewerId = context.userId;
    const counterpartyUserId = input.userId;
    if (counterpartyUserId === viewerId) {
      throw badRequest("Cannot open a trade sheet with yourself");
    }

    const { friendGroups, friendGroupMatches, storeRequests, users } = context.repos;

    // No shared group is the same answer as no such user: the viewer can see
    // nothing of either, and two different answers would turn the route into an
    // account-existence probe.
    const groups = await friendGroups.sharedGroups(viewerId, counterpartyUserId);
    const [primaryGroup] = groups;
    if (primaryGroup === undefined) {
      // A store's account is in no group; its trades run in the groups the store runs.
      const storeGroups = await storeRequests.groupsSharedWithAccount(viewerId, counterpartyUserId);
      const store = storeGroups.length > 0 ? await users.getById(counterpartyUserId) : undefined;
      assertFound(store, "Member not found");
      return {
        counterparty: toCardTradeCounterparty(
          { userId: store.id, name: store.name, email: store.email, image: null },
          [],
        ),
        groups: storeGroups,
        othersHaveYourWants: [],
        othersWantYourHaves: [],
      };
    }

    // The profile is the same in every shared group, so one roster answers it;
    // revealed contacts are per group, so those are read from all of them.
    const members = await friendGroups.listMembers(primaryGroup.id);
    const member = members.find((row) => row.userId === counterpartyUserId);
    assertFound(member, "Member not found");

    const contactsByGroup = [];
    // Must preserve `groups`' sorted order: it decides attribution for rows shared by several groups.
    const matchesByGroup = [];
    for (const group of groups) {
      const scope = { groupId: group.id, viewerUserId: viewerId, counterpartyUserId };
      const [contacts, incoming, outgoing] = await Promise.all([
        friendGroups.getRevealedContactsForMembers(group.id),
        friendGroupMatches.othersHaveYourWants(scope),
        friendGroupMatches.othersWantYourHaves(scope),
      ]);
      contactsByGroup.push(contacts);
      matchesByGroup.push({ group, incoming, outgoing });
    }

    return {
      counterparty: toCardTradeCounterparty(
        {
          userId: member.userId,
          name: member.userName,
          email: member.userEmail,
          image: member.userImage,
        },
        contactsByGroup.map((contacts) => contacts.get(counterpartyUserId)),
      ),
      groups: groups.map((group) => ({ id: group.id, slug: group.slug, name: group.name })),
      othersHaveYourWants: toCardTradeSheetRows(
        matchesByGroup.map(({ group, incoming }) => ({ group, rows: incoming })),
      ),
      othersWantYourHaves: toCardTradeSheetRows(
        matchesByGroup.map(({ group, outgoing }) => ({ group, rows: outgoing })),
      ),
    };
  }),

  copyOptions: os.copyOptions.handler(({ input, context }): Promise<CardTradeCopyOptionsResponse> =>
    listTradeCopyOptions(context.repos, input.id, context.userId),
  ),

  accept: os.accept.handler(({ input, context }): Promise<CardTradeResponse> =>
    acceptTrade(context.transact, input.id, context.userId, input.copyIds),
  ),

  decline: os.decline.handler(({ input, context }): Promise<CardTradeResponse> =>
    declineTrade(context.transact, input.id, context.userId),
  ),

  cancel: os.cancel.handler(({ input, context }): Promise<CardTradeResponse> =>
    cancelTrade(context.transact, input.id, context.userId),
  ),

  setQuantity: os.setQuantity.handler(({ input, context }): Promise<CardTradeResponse> =>
    setTradeQuantity(context.transact, input.id, context.userId, input.quantity),
  ),

  sync: os.sync.handler(({ input, context }): Promise<CardTradeResponse> =>
    applyTradeSync(context.transact, input.id, context.userId, {
      requestId: input.requestId,
      targetCollectionId: input.targetCollectionId,
      copyIds: input.copyIds,
      quantity: input.quantity,
    }),
  ),

  skipSync: os.skipSync.handler(({ input, context }): Promise<CardTradeResponse> =>
    skipTradeSync(context.transact, input.id, context.userId, {
      requestId: input.requestId,
      quantity: input.quantity,
    }),
  ),
};

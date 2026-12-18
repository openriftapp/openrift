import type { MoveListEntriesResolution } from "@openrift/shared/contracts/lists";
import type { ListIntent, ListKind, ListMoveResponse } from "@openrift/shared/types/api/list";
import { hydrateListRules } from "@openrift/shared/types/list-rule";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { sweepGiverTradesInGroups } from "../../groups/services/trade-supply.js";
import type { MoveEntry, NewEntryValues } from "../repositories/lists-entries.js";

const KIND_RANK: Record<ListKind, number> = { card: 0, printing: 1, copy: 2 };

async function groupIdsSharingLists(repos: Repos, listIds: readonly string[]): Promise<string[]> {
  const groupIds: string[] = [];
  for (const listId of listIds) {
    const groups = await repos.friendGroups.listGroupsSharingList(listId);
    groupIds.push(...groups.map((group) => group.groupId));
  }
  return groupIds;
}

/** The edit and the sweep of the owner's pending trades in every group sharing a trade list commit
 * together, and a sweep that would cancel a trade outside `cancelTradeIds` rolls the edit back. */
export function withTradeSupplySweep<T>(
  repos: Repos,
  transact: Transact,
  userId: string,
  lists: readonly { id: string; intent: ListIntent }[],
  cancelTradeIds: readonly string[],
  edit: (repos: Repos) => Promise<T>,
): Promise<T> {
  const tradeListIds = lists.filter((list) => list.intent === "trade").map((list) => list.id);
  if (tradeListIds.length === 0) {
    return edit(repos);
  }
  return transact(async (trxRepos) => {
    // Read first: deleting a list cascades its shares away.
    const groupIds = await groupIdsSharingLists(trxRepos, tradeListIds);
    const result = await edit(trxRepos);
    await sweepGiverTradesInGroups(trxRepos, userId, groupIds, cancelTradeIds);
    return result;
  });
}

function dropTargetId(
  kind: ListKind,
  target: { cardId?: string; printingId?: string; copyId?: string },
): string {
  const id =
    kind === "card" ? target.cardId : kind === "printing" ? target.printingId : target.copyId;
  if (!id) {
    throw badRequest("Entry target does not match list kind");
  }
  return id;
}

/** Excludes one card or printing from the list's wish rules, or pins one copy on its trade rules,
 * against the rules stored when the write runs. */
export async function dropFromListRules(
  repos: Repos,
  transact: Transact,
  userId: string,
  listId: string,
  target: { cardId?: string; printingId?: string; copyId?: string },
  cancelTradeIds: readonly string[] = [],
) {
  const list = await repos.lists.getByIdForUser(listId, userId);
  assertFound(list, "Not found");
  const targetId = dropTargetId(list.kind, target);
  const ctx = await repos.lists.ruleMatchContext(list.kind, hydrateListRules(list.rules));
  const row = await transact((trxRepos) =>
    withTradeSupplySweep(
      trxRepos,
      (edit) => edit(trxRepos),
      userId,
      [list],
      cancelTradeIds,
      (editRepos) => editRepos.lists.dropFromRules(listId, userId, targetId, ctx),
    ),
  );
  assertFound(row, "Not found");
  return row;
}

/** Merge semantics mirror `bulkCreateEntries`: card/printing entries absorb into an
 * existing target keeping its tradeOverride; copy entries discard the source row. */
export async function moveListEntries(
  repos: Repos,
  transact: Transact,
  userId: string,
  fromListId: string,
  toListId: string,
  entryIds: string[],
  resolutions: MoveListEntriesResolution[] = [],
  mode: "move" | "copy" = "move",
  cancelTradeIds: readonly string[] = [],
): Promise<ListMoveResponse> {
  if (fromListId === toListId) {
    throw badRequest("Source and destination must differ");
  }

  const [source, destination] = await Promise.all([
    repos.lists.getByIdForUser(fromListId, userId),
    repos.lists.getByIdForUser(toListId, userId),
  ]);
  assertFound(source, "Source list not found");
  assertFound(destination, "Destination list not found");

  return transact(async (trxRepos) => {
    const entries = await trxRepos.lists.entriesForMove(fromListId, userId, entryIds);
    if (entries.length === 0) {
      return { moved: 0, merged: 0 };
    }

    const personalOnly = destination.intent !== "organize";
    if (source.kind === "copy" && personalOnly) {
      const owned = await trxRepos.lists.ownedCopyTargets(
        userId,
        entries.map((entry) => entry.copyId).filter((id) => id !== null),
        true,
      );
      if (owned.length !== entries.length) {
        throw badRequest("Group-shared copies and proxies can't be moved to a wish or trade list");
      }
    }
    const shared = { listId: toListId, userId, kind: destination.kind };
    const carry = (entry: MoveEntry) => ({
      pricePref: entry.pricePref,
      priceAbsoluteCents: entry.priceAbsoluteCents,
      tradeType: entry.tradeType,
    });
    const resolutionById = new Map(resolutions.map((r) => [r.entryId, r]));
    const widening = KIND_RANK[destination.kind] > KIND_RANK[source.kind];
    let insertable: NewEntryValues[];

    if (destination.kind === "copy" && source.kind === "copy") {
      insertable = entries.map((entry) => ({
        ...shared,
        ...carry(entry),
        cardId: null,
        printingId: null,
        copyId: entry.copyId,
        quantity: 1,
      }));
    } else if (destination.kind === "copy") {
      const picks = entries.map((entry) => {
        const copyIds = resolutionById.get(entry.id)?.copyIds;
        if (!copyIds) {
          throw badRequest("Pick the copies to move onto a copy list");
        }
        return { entry, copyIds };
      });
      const owned = await trxRepos.lists.ownedCopyTargets(
        userId,
        picks.flatMap((pick) => pick.copyIds),
        personalOnly,
      );
      const ownedById = new Map(owned.map((row) => [row.copyId, row]));
      insertable = picks.flatMap(({ entry, copyIds }) =>
        copyIds.map((copyId) => {
          const row = ownedById.get(copyId);
          const matches =
            row &&
            (source.kind === "printing"
              ? row.printingId === entry.printingId
              : entry.cardId !== null && row.cardIds.includes(entry.cardId));
          if (!matches) {
            throw badRequest("Picked copies must be yours and match the entry");
          }
          return {
            ...shared,
            ...carry(entry),
            cardId: null,
            printingId: null,
            copyId,
            quantity: 1,
          };
        }),
      );
    } else if (destination.kind === "printing" && widening) {
      const picks = entries.map((entry) => {
        const printingId = resolutionById.get(entry.id)?.printingId;
        if (!printingId) {
          throw badRequest("Pick the printing to move onto a printing list");
        }
        return { entry, printingId };
      });
      const printings = await trxRepos.lists.printingCardIds(picks.map((pick) => pick.printingId));
      const cardsByPrintingId = new Map(printings.map((row) => [row.id, row.cardIds]));
      insertable = picks.map(({ entry, printingId }) => {
        if (entry.cardId === null || !cardsByPrintingId.get(printingId)?.includes(entry.cardId)) {
          throw badRequest("Picked printing must belong to the entry's card");
        }
        return {
          ...shared,
          ...carry(entry),
          cardId: null,
          printingId,
          copyId: null,
          quantity: entry.quantity,
        };
      });
    } else {
      const narrowing = entries.flatMap((entry) =>
        destination.kind === "card" && entry.cardId === null && entry.resolvedPrintingId !== null
          ? [entry.resolvedPrintingId]
          : [],
      );
      const narrowedPrintings = await trxRepos.lists.printingCardIds(narrowing);
      const cardIdsByPrinting = new Map(narrowedPrintings.map((row) => [row.id, row.cardIds]));
      const cardFor = (entry: MoveEntry): string | null => {
        if (entry.cardId !== null || entry.resolvedPrintingId === null) {
          return entry.resolvedCardId;
        }
        const cardIds = cardIdsByPrinting.get(entry.resolvedPrintingId) ?? [];
        const picked = resolutionById.get(entry.id)?.cardId;
        if (picked !== undefined) {
          if (!cardIds.includes(picked)) {
            throw badRequest("Picked card must be on the entry's printing");
          }
          return picked;
        }
        if (cardIds.length > 1) {
          throw badRequest("Pick which card of the double-sided printing to keep");
        }
        return entry.resolvedCardId;
      };
      insertable = entries.map((entry) => {
        const target =
          destination.kind === "printing"
            ? { cardId: null, printingId: entry.resolvedPrintingId, copyId: null }
            : { cardId: cardFor(entry), printingId: null, copyId: null };
        if (target.cardId === null && target.printingId === null) {
          throw badRequest("Entry target could not be resolved");
        }
        return { ...shared, ...carry(entry), ...target, quantity: entry.quantity };
      });
    }

    const upsertResult = await trxRepos.lists.bulkCreateEntries(destination.kind, insertable);
    if (mode === "copy") {
      return { moved: entries.length, merged: upsertResult.updated };
    }

    const sourceIds = entries.map((entry) => entry.id);
    const sweepGroupIds =
      source.intent === "trade" ? await groupIdsSharingLists(trxRepos, [fromListId]) : [];
    const deleted = await trxRepos.lists.deleteEntriesByIds(sourceIds, fromListId, userId);
    const moved = Number(deleted.numDeletedRows);
    await sweepGiverTradesInGroups(trxRepos, userId, sweepGroupIds, cancelTradeIds);

    return { moved, merged: upsertResult.updated };
  });
}

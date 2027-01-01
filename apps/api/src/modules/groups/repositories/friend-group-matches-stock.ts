import type { Kysely } from "kysely";

import type { Database } from "../../../db/tables.js";
import { keyBatches } from "../../../lib/bind-batches.js";
import { withFace1 } from "../../../repositories/query-helpers.js";
import type { ListRuleProviders } from "../../lists/repositories/lists-rules.js";
import {
  assembleDemand,
  assembleSupply,
  buildRuleEvalContexts,
  loadManualEntries,
  loadSharedLists,
  loadUsers,
  netDemandAgainstLiveTrades,
} from "./friend-group-matches-shared.js";
import type { DemandEntry, MatchSharedList, SupplyEntry } from "./friend-group-matches-shared.js";

export interface WantedEntry {
  ownerUserId: string;
  cardId: string;
  /** Null for a wish that names no printing. */
  printingId: string | null;
  /** The wish names no printing but accepts only some of the card's. */
  isLimited: boolean;
  quantity: number;
  /** Null when a list rule added it. */
  addedAt: Date | null;
}

export interface OfferedCopies {
  supply: SupplyEntry[];
  ownerNames: Map<string, string | null>;
}

/** What the members of several groups want and offer. A list shared with two of them counts once. */
export function friendGroupStockRepo(db: Kysely<Database>, providers?: ListRuleProviders) {
  async function sharedLists(groupIds: readonly string[], intent: "wish" | "trade") {
    const lists = new Map<string, MatchSharedList>();
    for (const groupId of groupIds) {
      for (const list of await loadSharedLists(db, groupId, intent)) {
        lists.set(list.listId, list);
      }
    }
    return [...lists.values()];
  }

  async function frontCards(demand: readonly DemandEntry[]): Promise<Map<string, string>> {
    const printingIds = [...new Set(demand.flatMap((entry) => entry.printingId ?? []))];
    const cards = new Map<string, string>();
    for (const ids of keyBatches(printingIds)) {
      const rows = await withFace1(db.selectFrom("printings as p"))
        .select(["p.id", "pf.cardId"])
        .where("p.id", "in", ids)
        .execute();
      for (const row of rows) {
        cards.set(row.id, row.cardId);
      }
    }
    return cards;
  }

  /** The printings of every card that a list rule wants in chosen printings. */
  async function printingsOfRuleCards(demand: readonly DemandEntry[]) {
    const cardIds = [
      ...new Set(
        demand.flatMap((entry) => (entry.acceptablePrintingIds ? (entry.cardId ?? []) : [])),
      ),
    ];
    const printings = new Map<string, string[]>();
    for (const ids of keyBatches(cardIds)) {
      const rows = await db
        .selectFrom("printings as p")
        .innerJoin("faces as f", (join) =>
          join.on((eb) =>
            eb.or([eb("f.id", "=", eb.ref("p.face1Id")), eb("f.id", "=", eb.ref("p.face2Id"))]),
          ),
        )
        .select(["f.cardId", "p.id"])
        .where("f.cardId", "in", ids)
        .execute();
      for (const row of rows) {
        printings.set(row.cardId, [...(printings.get(row.cardId) ?? []), row.id]);
      }
    }
    return printings;
  }

  return {
    async wantedInGroups(groupIds: readonly string[]): Promise<WantedEntry[]> {
      const lists = await sharedLists(groupIds, "wish");
      const evalContextFor = await buildRuleEvalContexts(providers, lists);
      const demand = await netDemandAgainstLiveTrades(
        db,
        await assembleDemand(db, providers, lists, evalContextFor),
      );
      const cardOfPrinting = await frontCards(demand);
      const printingsOfCard = await printingsOfRuleCards(demand);
      return demand.flatMap((entry) => {
        const { printingId, acceptablePrintingIds: accepted } = entry;
        const cardId =
          entry.cardId ?? (printingId === null ? undefined : cardOfPrinting.get(printingId));
        return cardId === undefined
          ? []
          : [
              {
                ownerUserId: entry.ownerUserId,
                cardId,
                printingId,
                isLimited:
                  accepted !== null &&
                  (printingsOfCard.get(cardId) ?? []).some((id) => !accepted.has(id)),
                quantity: entry.buyQuantity,
                addedAt: entry.createdAt,
              },
            ];
      });
    },

    async offeredInGroups(groupIds: readonly string[]): Promise<OfferedCopies> {
      const lists = await sharedLists(groupIds, "trade");
      const evalContextFor = await buildRuleEvalContexts(providers, lists);
      const manualByList = await loadManualEntries(
        db,
        lists.map((list) => list.listId),
      );
      const { supply } = await assembleSupply(db, providers, lists, manualByList, evalContextFor);
      const owners = await loadUsers(db, [...new Set(supply.map((entry) => entry.ownerUserId))]);
      return {
        supply,
        ownerNames: new Map([...owners].map(([id, user]) => [id, user.name])),
      };
    },
  };
}

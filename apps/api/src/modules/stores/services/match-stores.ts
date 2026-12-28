import type { StoreSource } from "@openrift/shared/types/api/admin-store";

import type { Transact } from "../../../deps.js";
import { createEventLoopYielder } from "../../../lib/event-loop-yield.js";
import type { StoreRecord } from "../lib/store-match.js";
import { matchStoreRecords } from "../lib/store-match.js";
import { groupRecords, planStores } from "../lib/store-plan.js";

export interface MatchStoresResult {
  records: number;
  created: number;
  assigned: number;
  merged: number;
  updated: number;
  conflicts: number;
}

export function isMatchStoresNoop(result: MatchStoresResult): boolean {
  return result.created + result.assigned + result.merged + result.updated === 0;
}

/** Gives every platform record a store, and brings one store's records together. */
export async function matchStores(transact: Transact): Promise<MatchStoresResult> {
  return await transact(async ({ stores: repo }) => {
    await repo.lockMatching();
    const records = await repo.sourceRecords();
    const from = (source: StoreSource) => records.filter((record) => record.source === source);
    const yieldNow = createEventLoopYielder();
    const pairs = [
      ...(await matchStoreRecords(from("uvsgames"), from("playriftbound"), yieldNow)),
      // No other platform covers its region, so only its double registrations are looked for.
      ...(await matchStoreRecords(from("playloltcg"), [], yieldNow)),
    ];
    const { groups, conflicts } = groupRecords(records, pairs, await repo.distinctions());
    const plan = await planStores(
      groups,
      await repo.listStores(),
      await repo.redirectedSlugs(),
      yieldNow,
    );

    const links: { record: StoreRecord; storeId: string }[] = plan.assigns.flatMap((assign) =>
      assign.records.map((record) => ({ record, storeId: assign.storeId })),
    );
    const ids = await repo.createStores(plan.creates.map((create) => create.store));
    for (const { store, records: own } of plan.creates) {
      const storeId = ids.get(store.slug);
      if (storeId === undefined) {
        throw new Error(`The new store "${store.slug}" was not returned`);
      }
      links.push(...own.map((record) => ({ record, storeId })));
    }
    for (const [source, group] of Map.groupBy(links, (link) => link.record.source)) {
      await repo.assignRecords(
        source,
        group.map(({ record, storeId }) => ({ sourceId: record.sourceId, storeId })),
      );
    }
    for (const merge of plan.merges) {
      await repo.mergeStores(merge.intoId, merge.mergedIds);
    }
    for (const update of plan.updates) {
      await repo.updateFacts(update.id, update.facts);
    }
    return {
      records: records.length,
      created: plan.creates.length,
      assigned: links.length,
      merged: plan.merges.reduce((sum, merge) => sum + merge.mergedIds.length, 0),
      updated: plan.updates.length,
      conflicts,
    };
  });
}

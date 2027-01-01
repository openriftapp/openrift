import type { StoreUsageAction } from "@openrift/shared/types/api/store-demand";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";

export interface StoreUsageRow {
  action: StoreUsageAction;
  days: number;
  count: number;
}

export function storeUsageRepo(db: Kysely<Database>) {
  return {
    async record(storeId: string, day: string, action: StoreUsageAction): Promise<void> {
      await db
        .insertInto("storeUsage")
        .values({ storeId, day, action })
        .onConflict((oc) =>
          oc
            .columns(["storeId", "day", "action"])
            .doUpdateSet({ count: sql<number>`store_usage.count + 1` }),
        )
        .execute();
    },

    since(storeId: string, day: string): Promise<StoreUsageRow[]> {
      return db
        .selectFrom("storeUsage")
        .select(["action", sql<number>`count(*)::int`.as("days")])
        .select(sql<number>`sum(count)::int`.as("count"))
        .where("storeId", "=", storeId)
        .where("day", ">=", day)
        .groupBy("action")
        .orderBy("action")
        .execute();
    },
  };
}

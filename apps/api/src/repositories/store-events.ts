import type { Kysely, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../db/tables.js";

/**
 * Whether the uvsgames event `e` of the record `us` is also listed on
 * playriftbound: the same store and minute, under a name with something in common.
 */
export const ALSO_ON_PLAYRIFTBOUND = sql<SqlBool>`exists (
  select 1 from playriftbound_organizers po
    join playriftbound_events pe on pe.organizer_id = po.id
   where po.store_id = us.store_id and pe.start_at = e.start_at
     and pe.missing_since is null and pe.is_listed
     and similarity(pe.name, e.name) >= 0.2
)`;

/** Whether store `s` keeps its street address back; a hidden page hides it too. */
export const HIDES_ADDRESS = sql<SqlBool>`(s.is_hidden or s.is_address_hidden)`;

export const PUBLIC_LOCATION = sql<
  string | null
>`case when ${HIDES_ADDRESS} then s.city else s.address end`;

/** Takes the address off a store's archived events when the store keeps it back; promotion keeps it off. */
export async function dropHiddenLocations(db: Kysely<Database>, storeId: string): Promise<void> {
  await sql`
    update meta_events set location = null
     where location is not null
       and id in (
         select ms.meta_event_id from meta_event_stores ms join stores s on s.id = ms.store_id
          where s.id = ${storeId}::uuid and ${HIDES_ADDRESS}
       )
  `.execute(db);
}

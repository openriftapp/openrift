import type { SqlBool } from "kysely";
import { sql } from "kysely";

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

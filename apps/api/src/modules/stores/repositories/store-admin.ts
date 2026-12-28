import type { AdminStoreFilter, StoreSource } from "@openrift/shared/types/api/admin-store";
import type { Kysely, RawBuilder, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { containsPattern } from "../../../lib/like-pattern.js";

export interface AdminStoreRow {
  id: string;
  slug: string;
  name: string;
  address: string | null;
  country: string | null;
  sources: StoreSource[];
  isManaged: boolean;
  isHidden: boolean;
  isAddressHidden: boolean;
}

export interface DuplicatePairRow {
  storeId: string;
  otherId: string;
  meters: number | null;
}

const LIST_LIMIT = 50;
const DUPLICATE_LIMIT = 200;

/** Names this alike at the same spot are worth a look; further apart it is mostly branches. */
const NEARBY_METERS = 150;
const NEARBY_SIMILARITY = 0.3;
/** For a store added by hand without coordinates, where the name has to carry more. */
const UNPLACED_SIMILARITY = 0.5;

const IS_ON_PLATFORM = sql<SqlBool>`(
  exists (select 1 from playriftbound_organizers r where r.store_id = s.id)
  or exists (select 1 from uvsgames_stores r where r.store_id = s.id)
  or exists (select 1 from playloltcg_shops r where r.store_id = s.id)
)`;

const BRIEF = sql`s.id, s.slug, s.name, s.address, s.country, s.org_id is not null as is_managed,
  s.is_hidden, s.is_address_hidden, array_remove(array[
    case when exists (select 1 from playriftbound_organizers r where r.store_id = s.id) then 'playriftbound' end,
    case when exists (select 1 from uvsgames_stores r where r.store_id = s.id) then 'uvsgames' end,
    case when exists (select 1 from playloltcg_shops r where r.store_id = s.id) then 'playloltcg' end
  ], null) as sources`;

const FILTERS: Record<AdminStoreFilter, RawBuilder<SqlBool>> = {
  all: sql`true`,
  hidden: sql`(s.is_hidden or s.is_address_hidden)`,
  manual: sql`not ${IS_ON_PLATFORM}`,
  managed: sql`s.org_id is not null`,
};

export function storeAdminRepo(db: Kysely<Database>) {
  return {
    async list(term: string, filter: AdminStoreFilter): Promise<AdminStoreRow[]> {
      const pattern = containsPattern(term);
      const { rows } = await sql<AdminStoreRow>`
        select ${BRIEF} from stores s
         where ${FILTERS[filter]}
           and (${term} = '' or s.name ilike ${pattern} or s.address ilike ${pattern}
                or s.city ilike ${pattern} or s.slug = ${term})
         order by similarity(s.name, ${term}) desc, s.name, s.id
         limit ${LIST_LIMIT}
      `.execute(db);
      return rows;
    },

    async byIds(ids: readonly string[]): Promise<Map<string, AdminStoreRow>> {
      const { rows } = await sql<AdminStoreRow>`
        select ${BRIEF} from stores s where s.id = any (${ids}::uuid[])
      `.execute(db);
      return new Map(rows.map((row) => [row.id, row]));
    },

    /** Pairs that look like one store and that no admin told apart, the surest first. */
    async duplicatePairs(): Promise<DuplicatePairRow[]> {
      const { rows } = await sql<DuplicatePairRow>`
        with placed as (
          select a.id as store_id, b.id as other_id, similarity(a.name, b.name) as alike,
                 2 * 6371000 * asin(least(1, sqrt(
                   sin(radians(b.latitude - a.latitude) / 2) ^ 2
                   + cos(radians(a.latitude)) * cos(radians(b.latitude))
                     * sin(radians(b.longitude - a.longitude) / 2) ^ 2
                 ))) as meters
            from stores a
            join stores b on b.latitude between a.latitude - 0.002 and a.latitude + 0.002
                         and b.id > a.id
           where cos(radians(a.latitude)) * abs(b.longitude - a.longitude) < 0.002
        ), unplaced as (
          -- A name says enough without a place only when one other store in the country has it.
          select least(a.id, b.id) as store_id, greatest(a.id, b.id) as other_id
            from stores a join stores b on lower(b.name) = lower(a.name)
                                       and b.country = a.country and b.id <> a.id
           where a.latitude is null
             and (select count(*) from stores c
                   where lower(c.name) = lower(a.name) and c.country = a.country) = 2
          union
          select least(s.id, b.id), greatest(s.id, b.id)
            from stores s join stores b on b.name % s.name and b.id <> s.id
                                       and (b.country = s.country or b.country is null
                                            or s.country is null)
           where (s.latitude is null or b.latitude is null) and not ${IS_ON_PLATFORM}
             and similarity(s.name, b.name) >= ${UNPLACED_SIMILARITY}
        ), found as (
          select store_id, other_id, alike, round(meters)::int as meters from placed
           where meters <= ${NEARBY_METERS} and alike >= ${NEARBY_SIMILARITY}
          union all
          select store_id, other_id, 0, null from unplaced
        )
        select f.store_id, f.other_id, f.meters from found f
         where not exists (
           select 1 from store_distinctions d
            where d.first_store_id = f.store_id and d.second_store_id = f.other_id
         )
         order by f.meters is null, f.alike desc, f.store_id, f.other_id
         limit ${DUPLICATE_LIMIT}
      `.execute(db);
      return rows;
    },
  };
}

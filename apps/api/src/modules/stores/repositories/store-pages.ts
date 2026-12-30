import type { Kysely, Selectable, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoresTable } from "../../../db/tables/stores.js";
import { containsPattern } from "../../../lib/like-pattern.js";
import { inTransaction } from "../../../repositories/query-helpers.js";
import {
  ALSO_ON_PLAYRIFTBOUND,
  dropHiddenLocations,
  HIDES_ADDRESS,
  PUBLIC_LOCATION,
} from "../../../repositories/store-events.js";

export type StorePageRow = Selectable<StoresTable>;

export interface StoreListedEventRow {
  source: "uvsgames" | "playriftbound";
  externalId: string;
  name: string;
  startAt: Date;
  endAtEstimate: Date | null;
  /** Free text, or playriftbound's enum value (`CONSTRUCTED`). */
  eventFormat: string | null;
  entryFeeMinor: number | null;
  entryFeeCurrency: string | null;
  registeredCount: number | null;
  capacity: number | null;
}

export interface StoreSearchRow {
  slug: string;
  name: string;
  country: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  isAddressHidden: boolean;
  distanceKm: number | null;
  eventName: string | null;
  eventStartAt: Date | null;
}

export interface StorePastEventRow {
  slug: string;
  name: string;
  eventDate: string;
  format: string;
  playerCount: number | null;
}

const NEXT_EVENTS = sql`(
  select distinct on (store_id) store_id, name, start_at
    from (
      select o.store_id, e.name, e.start_at
        from playriftbound_events e join playriftbound_organizers o on o.id = e.organizer_id
       where e.start_at >= now() and e.missing_since is null and e.is_listed
      union all
      select us.store_id, e.name, e.start_at
        from uvsgames_events e join uvsgames_stores us on us.id = e.store_id
       where e.start_at >= now() and e.missing_since is null and e.display_status <> 'canceled'
    ) ahead
   where store_id is not null
   order by store_id, start_at, name
)`;

const SEARCH_COLUMNS = sql`s.slug, s.name, s.country, ${PUBLIC_LOCATION} as address, s.latitude,
  s.longitude, s.is_address_hidden, n.name as event_name, n.start_at as event_start_at`;

export function storePagesRepo(db: Kysely<Database>) {
  return {
    getById(id: string): Promise<StorePageRow | undefined> {
      return db.selectFrom("stores").selectAll().where("id", "=", id).executeTakeFirst();
    },

    async isOnPlatform(id: string): Promise<boolean> {
      const { rows } = await sql<{ found: boolean }>`
        select exists (select 1 from playriftbound_organizers where store_id = ${id}::uuid)
            or exists (select 1 from uvsgames_stores where store_id = ${id}::uuid)
            or exists (select 1 from playloltcg_shops where store_id = ${id}::uuid) as found
      `.execute(db);
      return rows[0]?.found === true;
    },

    /** False when nobody manages the store. */
    async setProPaidUntil(slug: string, paidUntil: string | null): Promise<boolean> {
      const result = await db
        .updateTable("stores")
        .set({ proPaidUntil: paidUntil })
        .where("slug", "=", slug)
        .where("orgId", "is not", null)
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    /** By its slug, or by one it had before it was merged. */
    getBySlug(slug: string): Promise<StorePageRow | undefined> {
      return db
        .selectFrom("stores as s")
        .selectAll("s")
        .where((eb) =>
          eb.or([
            eb("s.slug", "=", slug),
            eb(
              "s.id",
              "=",
              eb
                .selectFrom("storeSlugRedirects as r")
                .select("r.storeId")
                .where("r.slug", "=", slug),
            ),
          ]),
        )
        .executeTakeFirst();
    },

    /** By name, address or town; a hidden address is not searched. */
    async search(term: string): Promise<StoreSearchRow[]> {
      const pattern = containsPattern(term);
      const { rows } = await sql<StoreSearchRow>`
        select ${SEARCH_COLUMNS}, null::float8 as distance_km
          from stores s left join ${NEXT_EVENTS} n on n.store_id = s.id
         where not s.is_hidden
           and (s.name ilike ${pattern} or s.city ilike ${pattern}
                or (not s.is_address_hidden and s.address ilike ${pattern}))
         order by similarity(s.name, ${term}) > 0.6 desc, n.start_at is null,
                  similarity(s.name, ${term}) desc, s.id
         limit 20
      `.execute(db);
      return rows;
    },

    /** The closest stores with an event ahead, then the closest without one. */
    async nearby(latitude: number, longitude: number): Promise<StoreSearchRow[]> {
      const { rows } = await sql<StoreSearchRow>`
        with near as (
          select ${SEARCH_COLUMNS}, n.store_id is null as is_quiet,
                 2 * 6371 * asin(least(1, sqrt(
                   sin(radians(s.latitude - ${latitude}::float8) / 2) ^ 2
                   + cos(radians(${latitude}::float8)) * cos(radians(s.latitude))
                     * sin(radians(s.longitude - ${longitude}::float8) / 2) ^ 2
                 ))) as distance_km
            from stores s left join ${NEXT_EVENTS} n on n.store_id = s.id
           where not ${HIDES_ADDRESS} and s.latitude is not null and s.longitude is not null
        ), ranked as (
          select *, row_number() over (partition by is_quiet order by distance_km) as place
            from near
           where distance_km <= case when is_quiet then 25 else 150 end
        )
        select * from ranked
         where place <= case when is_quiet then 10 else 20 end
         order by is_quiet, distance_km
      `.execute(db);
      return rows;
    },

    /** From `pastDays` back, without end; an event on both platforms comes once. */
    async listedEvents(storeId: string, pastDays: number): Promise<StoreListedEventRow[]> {
      const since = sql<SqlBool>`e.start_at >= now() - make_interval(days => ${pastDays})`;
      const [uvsgames, playriftbound] = await Promise.all([
        db
          .selectFrom("uvsgamesStores as us")
          .innerJoin("uvsgamesEvents as e", "e.storeId", "us.id")
          .select(["e.externalId", "e.name", "e.startAt", "e.endAtEstimate", "e.eventFormat"])
          .where("us.storeId", "=", storeId)
          .where("e.missingSince", "is", null)
          .where("e.displayStatus", "!=", "canceled")
          .where(since)
          .where(sql<SqlBool>`not ${ALSO_ON_PLAYRIFTBOUND}`)
          .execute(),
        db
          .selectFrom("playriftboundOrganizers as o")
          .innerJoin("playriftboundEvents as e", "e.organizerId", "o.id")
          .select([
            "e.tournamentId as externalId",
            "e.name",
            "e.startAt",
            "e.format as eventFormat",
          ])
          .select(["e.entryFeeMinor", "e.entryFeeCurrency", "e.registeredCount"])
          .select("e.participantCapacity as capacity")
          .where("o.storeId", "=", storeId)
          .where("e.missingSince", "is", null)
          .where("e.isListed", "=", true)
          .where(since)
          .execute(),
      ]);
      return [
        ...uvsgames.map((row) => ({
          ...row,
          source: "uvsgames" as const,
          entryFeeMinor: null,
          entryFeeCurrency: null,
          registeredCount: null,
          capacity: null,
        })),
        ...playriftbound.map((row) => ({
          ...row,
          source: "playriftbound" as const,
          endAtEstimate: null,
        })),
      ].toSorted(
        (a, b) =>
          a.startAt.getTime() - b.startAt.getTime() || a.externalId.localeCompare(b.externalId),
      );
    },

    async pastEvents(
      storeId: string,
      page: { limit: number; offset: number },
    ): Promise<{ rows: StorePastEventRow[]; total: number }> {
      const held = db
        .selectFrom("metaEvents as me")
        .where(
          "me.id",
          "in",
          db
            .selectFrom("metaEventStores as ms")
            .select("ms.metaEventId")
            .where("ms.storeId", "=", storeId),
        )
        .where("me.status", "=", "complete")
        .where(sql<SqlBool>`me.event_date <= (now() at time zone 'utc')::date`);
      const [rows, count] = await Promise.all([
        held
          .select(["me.slug", "me.name", "me.eventDate", "me.format", "me.playerCount"])
          .orderBy("me.eventDate", "desc")
          .orderBy("me.id")
          .limit(page.limit)
          .offset(page.offset)
          .execute(),
        held.select((eb) => eb.fn.countAll<string>().as("total")).executeTakeFirstOrThrow(),
      ]);
      return { rows, total: Number(count.total) };
    },

    /** Only stores whose page lists an event; the others are `noindex`. */
    async sitemapEntries(): Promise<{ slug: string; updatedAt: string }[]> {
      const rows = await db
        .selectFrom("stores as s")
        .select(["s.slug", "s.updatedAt"])
        .where("s.isHidden", "=", false)
        .where(
          sql<SqlBool>`s.id in (
            select us.store_id from uvsgames_events e
              join uvsgames_stores us on us.id = e.store_id
             where e.start_at >= now() and e.missing_since is null and e.display_status <> 'canceled'
            union
            select o.store_id from playriftbound_events e
              join playriftbound_organizers o on o.id = e.organizer_id
             where e.start_at >= now() and e.missing_since is null and e.is_listed
            union
            select ms.store_id from meta_event_stores ms
              join meta_events me on me.id = ms.meta_event_id
             where me.status = 'complete'
          )`,
        )
        .orderBy("s.slug")
        .execute();
      return rows.map((row) => ({ slug: row.slug, updatedAt: row.updatedAt.toISOString() }));
    },

    /** Its current slug, and every one that leads to it. */
    async slugsOf(storeId: string): Promise<string[]> {
      const { rows } = await sql<{ slug: string }>`
        select slug from stores where id = ${storeId}::uuid
        union select slug from store_slug_redirects where store_id = ${storeId}::uuid
      `.execute(db);
      return rows.map((row) => row.slug);
    },

    archivedEvents(storeId: string): Promise<{ id: string; slug: string }[]> {
      return db
        .selectFrom("metaEvents")
        .select(["id", "slug"])
        .where("id", "in", (eb) =>
          eb
            .selectFrom("metaEventStores as ms")
            .select("ms.metaEventId")
            .where("ms.storeId", "=", storeId),
        )
        .execute();
    },

    /** Hiding also takes the address off the store's archived events. */
    updateVisibility(
      slug: string,
      patch: { isHidden?: boolean; isAddressHidden?: boolean },
    ): Promise<boolean> {
      return inTransaction(db, async (trx) => {
        const store = await trx
          .updateTable("stores")
          .set(patch)
          .where("slug", "=", slug)
          .returning("id")
          .executeTakeFirst();
        if (store === undefined) {
          return false;
        }
        await dropHiddenLocations(trx, store.id);
        return true;
      });
    },
  };
}

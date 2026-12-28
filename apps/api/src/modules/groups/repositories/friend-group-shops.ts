import type { Kysely, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { containsPattern } from "../../../lib/like-pattern.js";
import { lockKey } from "../../../repositories/query-helpers.js";
import {
  ALSO_ON_PLAYRIFTBOUND,
  HIDES_ADDRESS,
  PUBLIC_LOCATION,
} from "../../../repositories/store-events.js";

export type ShopEventSource = "uvsgames" | "playriftbound";

export interface GroupShopRow {
  storeId: string;
  storeSlug: string | null;
  name: string;
  isManaged: boolean;
  location: string | null;
  upcomingCount: number;
  nextEventAt: Date | null;
}

export type ShopSearchRow = Omit<GroupShopRow, "isManaged" | "nextEventAt" | "storeSlug">;

export interface ShopEventRow {
  source: ShopEventSource;
  externalId: string;
  name: string;
  startAt: Date;
  storeId: string;
  storeName: string;
  /** Free text, or playriftbound's enum value (`CONSTRUCTED`). */
  eventFormat: string | null;
}

export interface ShopFeedEventRow {
  source: ShopEventSource;
  externalId: string;
  name: string;
  startAt: Date;
  endAtEstimate: Date | null;
  storeName: string;
  location: string | null;
  eventFormat: string | null;
}

const SEARCH_LIMIT = 20;

function byStart<T extends { startAt: Date; externalId: string }>(a: T, b: T): number {
  return a.startAt.getTime() - b.startAt.getTime() || a.externalId.localeCompare(b.externalId);
}

/** Every listed event ahead, with its store, on every platform. */
const UPCOMING = sql<{ storeId: string; startAt: Date }>`(
  select us.store_id, e.start_at
    from uvsgames_events e join uvsgames_stores us on us.id = e.store_id
   where e.start_at >= now() and e.missing_since is null and not ${ALSO_ON_PLAYRIFTBOUND}
  union all
  select o.store_id, e.start_at
    from playriftbound_events e join playriftbound_organizers o on o.id = e.organizer_id
   where e.start_at >= now() and e.missing_since is null and e.is_listed
)`;

export function friendGroupShopsRepo(db: Kysely<Database>) {
  /** Both platforms' events from `pastDays` back; `horizonDays` bounds the future, if given. */
  async function listGroupEvents(
    groupId: string,
    pastDays: number,
    horizonDays?: number,
  ): Promise<(ShopEventRow & ShopFeedEventRow)[]> {
    const future =
      horizonDays === undefined
        ? sql<SqlBool>`true`
        : sql<SqlBool>`e.start_at < now() + make_interval(days => ${horizonDays})`;
    const [uvsgames, playriftbound] = await Promise.all([
      db
        .selectFrom("friendGroupShops as fgs")
        .innerJoin("stores as s", "s.id", "fgs.storeId")
        .innerJoin("uvsgamesStores as us", "us.storeId", "s.id")
        .innerJoin("uvsgamesEvents as e", "e.storeId", "us.id")
        .select([
          "e.externalId as externalId",
          "e.name as name",
          "e.startAt as startAt",
          "e.endAtEstimate as endAtEstimate",
          "s.id as storeId",
          "s.name as storeName",
          sql<string | null>`case when ${HIDES_ADDRESS} then s.city else e.location end`.as(
            "location",
          ),
          "e.eventFormat as eventFormat",
        ])
        .where("fgs.groupId", "=", groupId)
        .where("e.missingSince", "is", null)
        .where(sql<SqlBool>`not ${ALSO_ON_PLAYRIFTBOUND}`)
        .where(sql<SqlBool>`e.start_at >= now() - make_interval(days => ${pastDays})`)
        .where(future)
        .execute(),
      db
        .selectFrom("friendGroupShops as fgs")
        .innerJoin("stores as s", "s.id", "fgs.storeId")
        .innerJoin("playriftboundOrganizers as o", "o.storeId", "s.id")
        .innerJoin("playriftboundEvents as e", "e.organizerId", "o.id")
        .select([
          "e.tournamentId as externalId",
          "e.name as name",
          "e.startAt as startAt",
          "s.id as storeId",
          "s.name as storeName",
          sql<string | null>`case when ${HIDES_ADDRESS} then s.city else o.address end`.as(
            "location",
          ),
          "e.format as eventFormat",
        ])
        .where("fgs.groupId", "=", groupId)
        .where("e.missingSince", "is", null)
        .where("e.isListed", "=", true)
        .where(sql<SqlBool>`e.start_at >= now() - make_interval(days => ${pastDays})`)
        .where(future)
        .execute(),
    ]);
    return [
      ...uvsgames.map((row) => ({ ...row, source: "uvsgames" as const })),
      ...playriftbound.map((row) => ({
        ...row,
        source: "playriftbound" as const,
        endAtEstimate: null,
      })),
    ].toSorted(byStart);
  }

  return {
    listShops(groupId: string): Promise<GroupShopRow[]> {
      return db
        .selectFrom("friendGroupShops as fgs")
        .innerJoin("stores as s", "s.id", "fgs.storeId")
        .leftJoin(UPCOMING.as("u"), "u.storeId", "s.id")
        .select((eb) => [
          "s.id as storeId",
          sql<string | null>`case when s.is_hidden then null else s.slug end`.as("storeSlug"),
          "s.name as name",
          eb("s.orgId", "is not", null).$castTo<boolean>().as("isManaged"),
          PUBLIC_LOCATION.as("location"),
          sql<number>`count(u.start_at)::int`.as("upcomingCount"),
          eb.fn.min<Date | null>("u.startAt").as("nextEventAt"),
        ])
        .where("fgs.groupId", "=", groupId)
        .groupBy("s.id")
        .orderBy(sql`lower(s.name)`)
        .orderBy("s.id")
        .execute();
    },

    /** Call inside a transaction. */
    async lockShops(groupId: string): Promise<void> {
      await lockKey(db, `group-shops:${groupId}`);
    },

    async countShops(groupId: string): Promise<number> {
      const row = await db
        .selectFrom("friendGroupShops")
        .select((eb) => eb.fn.countAll<string>().as("total"))
        .where("groupId", "=", groupId)
        .executeTakeFirstOrThrow();
      return Number(row.total);
    },

    /** Only shops with an upcoming Riftbound event listed, by the name either platform gives them. */
    searchShops(term: string): Promise<ShopSearchRow[]> {
      const pattern = containsPattern(term.trim());
      return db
        .selectFrom("stores as s")
        .innerJoin(UPCOMING.as("u"), "u.storeId", "s.id")
        .select([
          "s.id as storeId",
          "s.name as name",
          PUBLIC_LOCATION.as("location"),
          sql<number>`count(*)::int`.as("upcomingCount"),
        ])
        .where("s.isHidden", "=", false)
        .where((eb) =>
          eb.or([
            eb("s.name", "ilike", pattern),
            eb("s.city", "ilike", pattern),
            eb.and([eb("s.isAddressHidden", "=", false), eb("s.address", "ilike", pattern)]),
            eb(
              "s.id",
              "in",
              eb
                .selectFrom("uvsgamesStores as r")
                .select("r.storeId")
                .where("r.name", "ilike", pattern),
            ),
            eb(
              "s.id",
              "in",
              eb
                .selectFrom("playriftboundOrganizers as r")
                .select("r.storeId")
                .where("r.name", "ilike", pattern),
            ),
          ]),
        )
        .groupBy("s.id")
        .orderBy(sql`lower(s.name)`)
        .orderBy("s.id")
        .limit(SEARCH_LIMIT)
        .execute();
    },

    async linkShop(values: { groupId: string; storeId: string }): Promise<void> {
      await db
        .insertInto("friendGroupShops")
        .values(values)
        .onConflict((oc) => oc.columns(["groupId", "storeId"]).doNothing())
        .execute();
    },

    async unlinkShop(groupId: string, storeId: string): Promise<boolean> {
      const result = await db
        .deleteFrom("friendGroupShops")
        .where("groupId", "=", groupId)
        .where("storeId", "=", storeId)
        .executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    async storeExists(storeId: string): Promise<boolean> {
      const row = await db
        .selectFrom("stores")
        .select("id")
        .where("id", "=", storeId)
        .where("isHidden", "=", false)
        .executeTakeFirst();
      return row !== undefined;
    },

    listFeedEvents(groupId: string, pastDays: number): Promise<ShopFeedEventRow[]> {
      return listGroupEvents(groupId, pastDays);
    },

    listEventsInWindow(
      groupId: string,
      pastDays: number,
      horizonDays: number,
    ): Promise<ShopEventRow[]> {
      return listGroupEvents(groupId, pastDays, horizonDays);
    },

    /** uvsgames only: it feeds the suggestions for linking a tournament to its uvsgames event. */
    async listEventsBetween(groupId: string, from: Date, to: Date): Promise<ShopEventRow[]> {
      const rows = await db
        .selectFrom("friendGroupShops as fgs")
        .innerJoin("stores as s", "s.id", "fgs.storeId")
        .innerJoin("uvsgamesStores as us", "us.storeId", "s.id")
        .innerJoin("uvsgamesEvents as e", "e.storeId", "us.id")
        .select([
          "e.externalId as externalId",
          "e.name as name",
          "e.startAt as startAt",
          "s.id as storeId",
          "s.name as storeName",
          "e.eventFormat as eventFormat",
        ])
        .where("fgs.groupId", "=", groupId)
        .where(sql<SqlBool>`date_trunc('milliseconds', e.start_at) >= ${from}`)
        .where(sql<SqlBool>`date_trunc('milliseconds', e.start_at) < ${to}`)
        .orderBy("e.startAt", "asc")
        .orderBy("e.externalId", "asc")
        .execute();
      return rows.map((row) => ({ ...row, source: "uvsgames" as const }));
    },
  };
}

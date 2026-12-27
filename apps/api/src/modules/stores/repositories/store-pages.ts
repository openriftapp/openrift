import type { Kysely, Selectable, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoresTable } from "../../../db/tables/stores.js";
import { inTransaction } from "../../../repositories/query-helpers.js";
import { ALSO_ON_PLAYRIFTBOUND } from "../../../repositories/store-events.js";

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

export interface StorePastEventRow {
  slug: string;
  name: string;
  eventDate: string;
  format: string;
  playerCount: number | null;
}

export function storePagesRepo(db: Kysely<Database>) {
  return {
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

    /** Hiding also takes the address off the store's archived events; promotion keeps it off. */
    updateVisibility(
      slug: string,
      patch: { isHidden?: boolean; isAddressHidden?: boolean },
    ): Promise<boolean> {
      return inTransaction(db, async (trx) => {
        const store = await trx
          .updateTable("stores")
          .set(patch)
          .where("slug", "=", slug)
          .returning(["id", "isHidden", "isAddressHidden"])
          .executeTakeFirst();
        if (store !== undefined && (store.isHidden || store.isAddressHidden)) {
          await trx
            .updateTable("metaEvents")
            .set({ location: null })
            .where("location", "is not", null)
            .where("id", "in", (eb) =>
              eb
                .selectFrom("metaEventStores as ms")
                .select("ms.metaEventId")
                .where("ms.storeId", "=", store.id),
            )
            .execute();
        }
        return store !== undefined;
      });
    },
  };
}

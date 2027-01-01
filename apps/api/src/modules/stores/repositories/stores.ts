import type { StoreSource } from "@openrift/shared/types/api/admin-store";
import type { Insertable, Kysely, Selectable, SqlBool } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoresTable } from "../../../db/tables/stores.js";
import { keyBatches, rowBatches } from "../../../lib/bind-batches.js";
import { lockKey } from "../../../repositories/query-helpers.js";
import { dropHiddenLocations } from "../../../repositories/store-events.js";

/** One platform's record of a store. */
export interface StoreSourceRow {
  source: StoreSource;
  sourceId: string;
  storeId: string | null;
  name: string;
  address: string | null;
  city: string | null;
  /** ISO 3166-1 alpha-2 */
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  website: string | null;
  email: string | null;
}

export type StoreFacts = Pick<
  Selectable<StoresTable>,
  "name" | "address" | "city" | "country" | "latitude" | "longitude" | "website"
>;

export type StoreRow = StoreFacts & Pick<Selectable<StoresTable>, "id" | "slug" | "orgId">;

export type NewStore = StoreFacts & Pick<Insertable<StoresTable>, "slug">;

const FACT_COLUMNS = [
  "name",
  "address",
  "city",
  "country",
  "latitude",
  "longitude",
  "website",
] as const;

const PLATFORM_TABLE: Record<StoreSource, string> = {
  playriftbound: "playriftbound_organizers",
  uvsgames: "uvsgames_stores",
  playloltcg: "playloltcg_shops",
};

/** The same for both orders of two stores. */
export function distinctionKey(storeId: string, otherId: string): string {
  return storeId < otherId ? `${storeId} ${otherId}` : `${otherId} ${storeId}`;
}

export function storesRepo(db: Kysely<Database>) {
  return {
    /** Call inside a transaction. */
    lockMatching(): Promise<void> {
      return lockKey(db, "stores:match");
    },

    /** Every platform's records, or only those of one store. */
    async sourceRecords(storeId?: string): Promise<StoreSourceRow[]> {
      const [playriftbound, uvsgames, playloltcg] = await Promise.all([
        db
          .selectFrom("playriftboundOrganizers")
          .select(["id", "storeId", "name", "address", "city", "latitude", "longitude"])
          .select(["website", "email"])
          .$if(storeId !== undefined, (qb) => qb.where("storeId", "=", storeId ?? null))
          .orderBy("id")
          .execute(),
        db
          .selectFrom("uvsgamesStores as s")
          .select(["s.id", "s.storeId", "s.name", "s.city", "s.country", "s.latitude"])
          .select(["s.longitude", "s.website", "s.email"])
          // A store the listing no longer carries has no address of its own, only its events do.
          .select((eb) =>
            eb.fn
              .coalesce(
                "s.address",
                eb
                  .selectFrom("uvsgamesEvents as e")
                  .select("e.location")
                  .whereRef("e.storeId", "=", "s.id")
                  .where("e.location", "is not", null)
                  .orderBy(sql`e.start_at > now()`)
                  .orderBy("e.startAt", "desc")
                  .orderBy("e.externalId")
                  .limit(1),
              )
              .as("address"),
          )
          .$if(storeId !== undefined, (qb) => qb.where("s.storeId", "=", storeId ?? null))
          .orderBy("s.id")
          .execute(),
        db
          .selectFrom("playloltcgShops")
          .select(["id", "storeId", "name", "address", "city", "latitude", "longitude"])
          .$if(storeId !== undefined, (qb) => qb.where("storeId", "=", storeId ?? null))
          .orderBy("id")
          .execute(),
      ]);
      return [
        ...playriftbound.map(({ id, ...row }) => ({
          ...row,
          source: "playriftbound" as const,
          sourceId: id,
          country: null,
        })),
        ...uvsgames.map(({ id, ...row }) => ({
          ...row,
          source: "uvsgames" as const,
          sourceId: String(id),
        })),
        ...playloltcg.map(({ id, ...row }) => ({
          ...row,
          source: "playloltcg" as const,
          sourceId: String(id),
          country: "CN",
          website: null,
          email: null,
        })),
      ];
    },

    listStores(): Promise<StoreRow[]> {
      return db
        .selectFrom("stores")
        .select(["id", "slug", "orgId", ...FACT_COLUMNS])
        .execute();
    },

    /** Keys as `distinctionKey` builds them. */
    async distinctions(): Promise<Set<string>> {
      const rows = await db
        .selectFrom("storeDistinctions")
        .select(["firstStoreId", "secondStoreId"])
        .execute();
      return new Set(rows.map((row) => distinctionKey(row.firstStoreId, row.secondStoreId)));
    },

    async addDistinction(storeId: string, otherId: string, adminId: string): Promise<void> {
      const [firstStoreId, secondStoreId] =
        storeId < otherId ? [storeId, otherId] : [otherId, storeId];
      await db
        .insertInto("storeDistinctions")
        .values({ firstStoreId, secondStoreId, createdByUserId: adminId })
        .onConflict((oc) => oc.columns(["firstStoreId", "secondStoreId"]).doNothing())
        .execute();
    },

    async redirectedSlugs(): Promise<string[]> {
      const rows = await db.selectFrom("storeSlugRedirects").select("slug").execute();
      return rows.map((row) => row.slug);
    },

    async createStores(stores: readonly NewStore[]): Promise<Map<string, string>> {
      const ids = new Map<string, string>();
      for (const batch of rowBatches(stores)) {
        const rows = await db
          .insertInto("stores")
          .values(batch)
          .returning(["id", "slug"])
          .execute();
        for (const row of rows) {
          ids.set(row.slug, row.id);
        }
      }
      return ids;
    },

    async updateFacts(id: string, facts: StoreFacts): Promise<void> {
      await db.updateTable("stores").set(facts).where("id", "=", id).execute();
      await sql`
        update users set name = ${facts.name}
         where id = (select user_id from store_accounts where store_id = ${id}::uuid)
           and name is distinct from ${facts.name}
      `.execute(db);
    },

    /** Points platform records at their store; `sourceIds` are keys of that platform's table. */
    async assignRecords(
      source: StoreSource,
      links: readonly { sourceId: string; storeId: string }[],
    ): Promise<void> {
      const table = sql.table(PLATFORM_TABLE[source]);
      const ordered = links.toSorted((a, b) => (a.sourceId < b.sourceId ? -1 : 1));
      for (const batch of keyBatches(ordered)) {
        // Locked in key order first: a platform sync writes the same rows in batches.
        await sql`
          select 1 from ${table} where id::text = any (${batch.map((link) => link.sourceId)}::text[])
          order by id for update
        `.execute(db);
        const values = sql.join(
          batch.map((link) => sql`(${link.sourceId}::text, ${link.storeId}::uuid)`),
        );
        await sql`
          update ${table} t set store_id = v.store_id
          from (values ${values}) as v (source_id, store_id)
          where t.id::text = v.source_id and t.store_id is distinct from v.store_id
        `.execute(db);
      }
    },

    /** Moves every record, follower, claim and slug of the merged stores to `intoId`, then deletes them. What one of them hides stays hidden. Returns the logos whose files are left over. */
    async mergeStores(intoId: string, mergedIds: readonly string[]): Promise<string[]> {
      // Holds back a group following a merged store now, whose row the delete would drop.
      await sql`
        select 1 from stores where id = any (${mergedIds}::uuid[]) order by id for update
      `.execute(db);
      const inMerged = sql<SqlBool>`store_id = any (${mergedIds}::uuid[])`;
      for (const table of [
        "playriftboundOrganizers",
        "uvsgamesStores",
        "playloltcgShops",
        "storeSlugRedirects",
        "storeClaims",
      ] as const) {
        await db.updateTable(table).set({ storeId: intoId }).where(inMerged).execute();
      }
      await sql`
        insert into friend_group_shops (group_id, store_id, created_at)
        select group_id, ${intoId}::uuid, min(created_at) from friend_group_shops
         where store_id = any (${mergedIds}::uuid[]) group by group_id
        on conflict do nothing
      `.execute(db);
      await sql`
        insert into store_distinctions (first_store_id, second_store_id, created_by_user_id, created_at)
        select least(${intoId}::uuid, other_id), greatest(${intoId}::uuid, other_id),
               created_by_user_id, created_at
          from (
            select case when first_store_id = any (${mergedIds}::uuid[]) then second_store_id
                        else first_store_id end as other_id, created_by_user_id, created_at
              from store_distinctions
             where first_store_id = any (${mergedIds}::uuid[]) or second_store_id = any (${mergedIds}::uuid[])
          ) d
         where other_id <> ${intoId}::uuid and other_id <> all (${mergedIds}::uuid[])
        on conflict do nothing
      `.execute(db);
      await sql`
        insert into store_member_choices (user_id, store_id, is_showing_on_lists, is_getting_stock_emails)
        select user_id, ${intoId}::uuid, bool_and(is_showing_on_lists), bool_or(is_getting_stock_emails)
          from store_member_choices where store_id = any (${mergedIds}::uuid[]) group by user_id
        on conflict do nothing
      `.execute(db);
      await sql`
        insert into store_slug_redirects (slug, store_id)
        select slug, ${intoId}::uuid from stores where id = any (${mergedIds}::uuid[])
      `.execute(db);
      await sql`
        update stores s set is_hidden = s.is_hidden or m.is_hidden,
               is_address_hidden = s.is_address_hidden or m.is_address_hidden
          from (select bool_or(is_hidden) as is_hidden, bool_or(is_address_hidden) as is_address_hidden
                  from stores where id = any (${mergedIds}::uuid[])) m
         where s.id = ${intoId}::uuid and (m.is_hidden or m.is_address_hidden)
      `.execute(db);
      const logos = await db
        .selectFrom("storeProfiles")
        .select("logoUrl")
        .where(inMerged)
        .where("logoUrl", "is not", null)
        .$narrowType<{ logoUrl: string }>()
        .execute();
      await db
        .deleteFrom("stores")
        .where(sql<SqlBool>`id = any (${mergedIds}::uuid[])`)
        .execute();
      await dropHiddenLocations(db, intoId);
      return logos.map((row) => row.logoUrl);
    },
  };
}

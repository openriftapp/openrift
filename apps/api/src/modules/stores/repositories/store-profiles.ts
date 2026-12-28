import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoreProfilesTable } from "../../../db/tables/stores.js";
import { inTransaction } from "../../../repositories/query-helpers.js";

export type StoreProfileRow = Selectable<StoreProfilesTable>;

export type StoreProfileValues = Pick<
  StoreProfileRow,
  "description" | "website" | "openingHours" | "hoursNote" | "links"
>;

export interface StoreGroupRow {
  id: string;
  name: string;
  memberCount: number;
  isConfirmed: boolean;
}

export interface ManagedStoreRow {
  slug: string;
  name: string;
  city: string | null;
}

/** Returns the logo whose file is left over. */
async function dropProfile(trx: Kysely<Database>, storeId: string): Promise<string | null> {
  await trx.deleteFrom("storeGroups").where("storeId", "=", storeId).execute();
  const profile = await trx
    .deleteFrom("storeProfiles")
    .where("storeId", "=", storeId)
    .returning("logoUrl")
    .executeTakeFirst();
  return profile?.logoUrl ?? null;
}

export function storeProfilesRepo(db: Kysely<Database>) {
  return {
    get(storeId: string): Promise<StoreProfileRow | undefined> {
      return db
        .selectFrom("storeProfiles")
        .selectAll()
        .where("storeId", "=", storeId)
        .executeTakeFirst();
    },

    async save(storeId: string, values: StoreProfileValues): Promise<void> {
      await db
        .insertInto("storeProfiles")
        .values({ storeId, ...values })
        .onConflict((oc) => oc.column("storeId").doUpdateSet(values))
        .execute();
    },

    async setLogo(storeId: string, logoUrl: string | null): Promise<void> {
      await db
        .insertInto("storeProfiles")
        .values({ storeId, logoUrl })
        .onConflict((oc) => oc.column("storeId").doUpdateSet({ logoUrl }))
        .execute();
    },

    /** The stores of every organization the user owns or manages. */
    listManaged(userId: string): Promise<ManagedStoreRow[]> {
      return db
        .selectFrom("organizationMembers as m")
        .innerJoin("stores as s", "s.orgId", "m.orgId")
        .select(["s.slug", "s.name", "s.city"])
        .where("m.userId", "=", userId)
        .where("m.role", "in", ["owner", "manager"])
        .orderBy("s.name")
        .orderBy("s.id")
        .execute();
    },

    async namesOfOrganization(orgId: string): Promise<{ id: string; name: string }[]> {
      return db
        .selectFrom("stores")
        .select(["id", "name"])
        .where("orgId", "=", orgId)
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    listOwned(): Promise<(ManagedStoreRow & { organizationName: string })[]> {
      return db
        .selectFrom("stores as s")
        .innerJoin("organizations as o", "o.id", "s.orgId")
        .select(["s.slug", "s.name", "s.city", "o.name as organizationName"])
        .orderBy("s.name")
        .orderBy("s.id")
        .execute();
    },

    /** Starts with an empty profile. Null when the store has an owner already. */
    setOwner(storeId: string, orgId: string): Promise<{ logoUrl: string | null } | null> {
      return inTransaction(db, async (trx) => {
        const result = await trx
          .updateTable("stores")
          .set({ orgId })
          .where("id", "=", storeId)
          .where("orgId", "is", null)
          .executeTakeFirst();
        if (result.numUpdatedRows === 0n) {
          return null;
        }
        return { logoUrl: await dropProfile(trx, storeId) };
      });
    },

    /** Also deletes what the owner entered. Undefined when the store has no owner. */
    clearOwner(slug: string): Promise<{ logoUrl: string | null } | undefined> {
      return inTransaction(db, async (trx) => {
        const store = await trx
          .updateTable("stores")
          .set({ orgId: null })
          .where("slug", "=", slug)
          .where("orgId", "is not", null)
          .returning("id")
          .executeTakeFirst();
        return store === undefined ? undefined : { logoUrl: await dropProfile(trx, store.id) };
      });
    },

    async listGroups(storeId: string): Promise<StoreGroupRow[]> {
      const rows = await db
        .selectFrom("storeGroups as sg")
        .innerJoin("friendGroups as g", "g.id", "sg.groupId")
        .select(["g.id", "g.name", "sg.isConfirmed"])
        .select((eb) =>
          eb
            .selectFrom("friendGroupMembers as m")
            .select(eb.fn.countAll<string>().as("count"))
            .whereRef("m.groupId", "=", "g.id")
            .as("memberCount"),
        )
        .where("sg.storeId", "=", storeId)
        .orderBy("g.name")
        .orderBy("g.id")
        .execute();
      return rows.map((row) => ({ ...row, memberCount: Number(row.memberCount) }));
    },

    async addGroup(storeId: string, groupId: string, isConfirmed: boolean): Promise<void> {
      await db
        .insertInto("storeGroups")
        .values({ storeId, groupId, isConfirmed })
        .onConflict((oc) => oc.columns(["storeId", "groupId"]).doNothing())
        .execute();
    },

    async confirmGroup(storeId: string, groupId: string): Promise<boolean> {
      const result = await db
        .updateTable("storeGroups")
        .set({ isConfirmed: true })
        .where("storeId", "=", storeId)
        .where("groupId", "=", groupId)
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async removeGroup(storeId: string, groupId: string): Promise<boolean> {
      const result = await db
        .deleteFrom("storeGroups")
        .where("storeId", "=", storeId)
        .where("groupId", "=", groupId)
        .executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    listGroupPages(
      groupId: string,
    ): Promise<
      { storeId: string; storeSlug: string | null; storeName: string; isConfirmed: boolean }[]
    > {
      return db
        .selectFrom("storeGroups as sg")
        .innerJoin("stores as s", "s.id", "sg.storeId")
        .select(["s.id as storeId", "s.name as storeName", "sg.isConfirmed"])
        .select(sql<string | null>`case when s.is_hidden then null else s.slug end`.as("storeSlug"))
        .where("sg.groupId", "=", groupId)
        .where("s.orgId", "is not", null)
        .orderBy("s.name")
        .orderBy("s.id")
        .execute();
    },
  };
}

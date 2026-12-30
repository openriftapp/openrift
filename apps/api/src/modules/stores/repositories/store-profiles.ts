import type { Kysely, Selectable } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoreProfilesTable } from "../../../db/tables/stores.js";
import { inTransaction } from "../../../repositories/query-helpers.js";

export type StoreProfileRow = Selectable<StoreProfilesTable>;

export type StoreProfileValues = Pick<
  StoreProfileRow,
  "description" | "website" | "openingHours" | "hoursNote" | "links"
>;

export interface ManagedStoreRow {
  slug: string;
  name: string;
  city: string | null;
}

/** Returns the logo whose file is left over. */
async function dropProfile(trx: Kysely<Database>, storeId: string): Promise<string | null> {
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

    async namesOfOrganization(
      orgId: string,
    ): Promise<{ id: string; slug: string; name: string }[]> {
      return db
        .selectFrom("stores")
        .select(["id", "slug", "name"])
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
          .set({ orgId, managedSince: new Date(), proPaidUntil: null })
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
          .set({ orgId: null, managedSince: null, proPaidUntil: null })
          .where("slug", "=", slug)
          .where("orgId", "is not", null)
          .returning("id")
          .executeTakeFirst();
        return store === undefined ? undefined : { logoUrl: await dropProfile(trx, store.id) };
      });
    },
  };
}

import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoreClaimsTable } from "../../../db/tables/stores.js";
import { lockKey } from "../../../repositories/query-helpers.js";

export type StoreClaim = Selectable<StoreClaimsTable>;

export type NewStoreClaim = Pick<StoreClaim, "userId" | "message"> &
  Partial<
    Pick<
      StoreClaim,
      "storeId" | "proposedName" | "proposedAddress" | "proposedCountry" | "proposedWebsite"
    >
  >;

export interface UserStoreClaimRow {
  id: string;
  status: StoreClaim["status"];
  storeSlug: string | null;
  storeName: string | null;
  proposedName: string | null;
  rejectNote: string | null;
  createdAt: Date;
}

export interface AdminStoreClaimRow extends StoreClaim {
  userName: string | null;
  userEmail: string;
  slug: string | null;
  name: string | null;
  address: string | null;
  website: string | null;
  orgId: string | null;
  emails: string[];
  phones: string[];
}

export interface ClaimConfirmationRow {
  id: string;
  storeName: string;
  claimantName: string | null;
  message: string;
  storeAnswer: StoreClaim["storeAnswer"];
}

export function storeClaimsRepo(db: Kysely<Database>) {
  return {
    /** Call inside a transaction, before counting a user's open claims. */
    lockUser(userId: string): Promise<void> {
      return lockKey(db, `store-claims:${userId}`);
    },

    /** Keeps a merge from deleting the store until this transaction ends; false when it is gone. */
    async holdStore(storeId: string): Promise<boolean> {
      const row = await db
        .selectFrom("stores")
        .select("id")
        .where("id", "=", storeId)
        .forKeyShare()
        .executeTakeFirst();
      return row !== undefined;
    },

    async holdClaimant(claimId: string): Promise<void> {
      await sql`
        select 1 from users
         where id = (select user_id from store_claims where id = ${claimId}::uuid)
           for key share
      `.execute(db);
    },

    async pendingByUser(userId: string): Promise<{ storeId: string | null }[]> {
      return db
        .selectFrom("storeClaims")
        .select("storeId")
        .where("userId", "=", userId)
        .where("status", "=", "pending")
        .execute();
    },

    async insert(claim: NewStoreClaim): Promise<void> {
      await db.insertInto("storeClaims").values(claim).execute();
    },

    listForUser(userId: string): Promise<UserStoreClaimRow[]> {
      return db
        .selectFrom("storeClaims as c")
        .leftJoin("stores as s", "s.id", "c.storeId")
        .select(["c.id", "c.status", "c.proposedName", "c.rejectNote", "c.createdAt"])
        .select(["s.slug as storeSlug", "s.name as storeName"])
        .where("c.userId", "=", userId)
        .where("c.status", "!=", "approved")
        .orderBy("c.createdAt", "desc")
        .limit(20)
        .execute();
    },

    async deletePending(id: string, userId: string): Promise<boolean> {
      const result = await db
        .deleteFrom("storeClaims")
        .where("id", "=", id)
        .where("userId", "=", userId)
        .where("status", "=", "pending")
        .executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    /** With the contact details the store published on the platforms. */
    listPending(): Promise<AdminStoreClaimRow[]> {
      return db
        .selectFrom("storeClaims as c")
        .innerJoin("users as u", "u.id", "c.userId")
        .leftJoin("stores as s", "s.id", "c.storeId")
        .selectAll("c")
        .select(["u.name as userName", "u.email as userEmail"])
        .select(["s.slug", "s.name", "s.address", "s.website", "s.orgId"])
        .select([
          sql<string[]>`array(
            select email from playriftbound_organizers where store_id = s.id and email is not null
            union select email from uvsgames_stores where store_id = s.id and email is not null
          )`.as("emails"),
          sql<string[]>`array(
            select distinct phone from playriftbound_organizers
             where store_id = s.id and phone is not null
          )`.as("phones"),
        ])
        .where("c.status", "=", "pending")
        .orderBy("c.createdAt")
        .execute();
    },

    /** Locks the row, so two admins cannot decide one claim. Call inside a transaction. */
    lockPending(id: string): Promise<StoreClaim | undefined> {
      return db
        .selectFrom("storeClaims")
        .selectAll()
        .where("id", "=", id)
        .where("status", "=", "pending")
        .forUpdate()
        .executeTakeFirst();
    },

    async setConfirmation(id: string, token: string, email: string): Promise<void> {
      await db
        .updateTable("storeClaims")
        .set({
          confirmationToken: token,
          confirmationEmail: email,
          confirmationSentAt: new Date(),
          storeAnswer: null,
          answeredAt: null,
        })
        .where("id", "=", id)
        .where("status", "=", "pending")
        .execute();
    },

    confirmationByToken(token: string): Promise<ClaimConfirmationRow | undefined> {
      return db
        .selectFrom("storeClaims as c")
        .innerJoin("users as u", "u.id", "c.userId")
        .leftJoin("stores as s", "s.id", "c.storeId")
        .select(["c.id", "c.message", "c.storeAnswer", "u.name as claimantName"])
        .select(sql<string>`coalesce(s.name, c.proposed_name)`.as("storeName"))
        .where("c.confirmationToken", "=", token)
        .where("c.status", "=", "pending")
        .executeTakeFirst();
    },

    /** The first answer to a link stays. */
    async recordAnswer(token: string, answer: "confirmed" | "denied"): Promise<boolean> {
      const result = await db
        .updateTable("storeClaims")
        .set({ storeAnswer: answer, answeredAt: new Date() })
        .where("confirmationToken", "=", token)
        .where("status", "=", "pending")
        .where("storeAnswer", "is", null)
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async resolve(
      id: string,
      outcome: Pick<StoreClaim, "status" | "rejectNote" | "storeId">,
      adminId: string,
    ): Promise<void> {
      await db
        .updateTable("storeClaims")
        .set({
          ...outcome,
          confirmationToken: null,
          resolvedAt: new Date(),
          resolvedByUserId: adminId,
        })
        .where("id", "=", id)
        .execute();
    },
  };
}

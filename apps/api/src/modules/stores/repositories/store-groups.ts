import { DAY_MS, formatDay } from "@openrift/shared/format-date";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { inTransaction } from "../../../repositories/query-helpers.js";
import type { Group, NewGroupValues } from "../../groups/repositories/friend-groups-shared.js";

export interface StoreGroupRow {
  id: string;
  slug: string;
  name: string;
  isOpen: boolean;
  memberCount: number;
  pendingRequestCount: number;
}

export interface GroupOfferRow {
  groupId: string;
  name: string;
  memberCount: number;
  offeredBy: string | null;
}

export interface DemandGroupRow {
  id: string;
  name: string;
  demandFrom: string | null;
}

/** Days that members who shared lists before a store took the group over have to react. */
const DEMAND_NOTICE_DAYS = 7;

function dayFromNow(days: number): string {
  return formatDay(new Date(Date.now() + days * DAY_MS));
}

export interface GroupStoreRow {
  slug: string;
  name: string;
  address: string | null;
  isHidden: boolean;
  isAddressHidden: boolean;
}

const MEMBER_COUNT = sql<number>`(
  select count(*)::int from friend_group_members m where m.group_id = g.id
)`;

/** Setting `store_id` gives the store's people their roles; database triggers do that. */
export function storeGroupsRepo(db: Kysely<Database>) {
  async function followStore(
    trx: Kysely<Database>,
    groupId: string,
    storeId: string,
  ): Promise<void> {
    await trx
      .insertInto("friendGroupShops")
      .values({ groupId, storeId })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  return {
    listForStore(storeId: string): Promise<StoreGroupRow[]> {
      return db
        .selectFrom("friendGroups as g")
        .select(["g.id", "g.slug", "g.name", "g.isOpen", MEMBER_COUNT.as("memberCount")])
        .select(
          sql<number>`(
            select count(*)::int from friend_group_invites i
             where i.group_id = g.id and i.direction = 'request'
          )`.as("pendingRequestCount"),
        )
        .where("g.storeId", "=", storeId)
        .orderBy("g.name")
        .orderBy("g.id")
        .execute();
    },

    listForDemand(storeId: string): Promise<DemandGroupRow[]> {
      return db
        .selectFrom("friendGroups")
        .select(["id", "name", "demandFrom"])
        .where("storeId", "=", storeId)
        .orderBy("name")
        .orderBy("id")
        .execute();
    },

    create(storeId: string, values: NewGroupValues & { isOpen: boolean }): Promise<Group> {
      return inTransaction(db, async (trx) => {
        const { id } = await trx
          .insertInto("friendGroups")
          .values(values)
          .returning("id")
          .executeTakeFirstOrThrow();
        await followStore(trx, id, storeId);
        return await trx
          .updateTable("friendGroups")
          .set({ storeId, demandFrom: dayFromNow(0) })
          .where("id", "=", id)
          .returningAll()
          .executeTakeFirstOrThrow();
      });
    },

    async storeOf(group: Pick<Group, "storeId">): Promise<GroupStoreRow | undefined> {
      if (group.storeId === null) {
        return;
      }
      return await db
        .selectFrom("stores")
        .select(["slug", "name", "address", "isHidden", "isAddressHidden"])
        .where("id", "=", group.storeId)
        .executeTakeFirst();
    },

    /** Offers made by someone who has since given the group away do not count. */
    listOffers(storeId: string): Promise<GroupOfferRow[]> {
      return db
        .selectFrom("friendGroupStoreOffers as o")
        .innerJoin("friendGroups as g", "g.id", "o.groupId")
        .innerJoin("friendGroupMembers as owner", (join) =>
          join
            .onRef("owner.groupId", "=", "g.id")
            .onRef("owner.userId", "=", "o.offeredByUserId")
            .on("owner.role", "=", "owner"),
        )
        .innerJoin("users as u", "u.id", "o.offeredByUserId")
        .select([
          "g.id as groupId",
          "g.name",
          "u.name as offeredBy",
          MEMBER_COUNT.as("memberCount"),
        ])
        .where("o.storeId", "=", storeId)
        .where("g.storeId", "is", null)
        .orderBy("o.createdAt")
        .orderBy("g.id")
        .execute();
    },

    async ownersOfOrganization(orgId: string): Promise<string[]> {
      const rows = await db
        .selectFrom("organizationMembers")
        .select("userId")
        .where("orgId", "=", orgId)
        .where("role", "=", "owner")
        .execute();
      return rows.map((row) => row.userId);
    },

    async offeredTo(groupId: string, ownerUserId: string): Promise<string | undefined> {
      const row = await db
        .selectFrom("friendGroupStoreOffers as o")
        .innerJoin("stores as s", "s.id", "o.storeId")
        .select("s.name")
        .where("o.groupId", "=", groupId)
        .where("o.offeredByUserId", "=", ownerUserId)
        .executeTakeFirst();
      return row?.name;
    },

    /** False when the same offer stands already. */
    async offer(groupId: string, storeId: string, offeredByUserId: string): Promise<boolean> {
      const values = { storeId, offeredByUserId, createdAt: new Date() };
      const row = await db
        .insertInto("friendGroupStoreOffers")
        .values({ groupId, ...values })
        .onConflict((oc) =>
          oc
            .column("groupId")
            .doUpdateSet(values)
            .where((eb) =>
              eb.or([
                eb("friendGroupStoreOffers.storeId", "!=", storeId),
                eb("friendGroupStoreOffers.offeredByUserId", "!=", offeredByUserId),
              ]),
            ),
        )
        .returning("groupId")
        .executeTakeFirst();
      return row !== undefined;
    },

    async deleteOffer(groupId: string, storeId?: string): Promise<boolean> {
      let query = db.deleteFrom("friendGroupStoreOffers").where("groupId", "=", groupId);
      if (storeId !== undefined) {
        query = query.where("storeId", "=", storeId);
      }
      const result = await query.executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    /** Undefined when the offer is gone, or its maker no longer owns the group. */
    acceptOffer(groupId: string, storeId: string): Promise<Group | undefined> {
      return inTransaction(db, async (trx) => {
        await trx
          .selectFrom("friendGroups")
          .select("id")
          .where("id", "=", groupId)
          .forUpdate()
          .execute();
        const offer = await trx
          .deleteFrom("friendGroupStoreOffers as o")
          .where("o.groupId", "=", groupId)
          .where("o.storeId", "=", storeId)
          .where((eb) =>
            eb.exists(
              eb
                .selectFrom("friendGroupMembers as m")
                .select("m.userId")
                .whereRef("m.groupId", "=", "o.groupId")
                .whereRef("m.userId", "=", "o.offeredByUserId")
                .where("m.role", "=", "owner"),
            ),
          )
          .returning("o.groupId")
          .executeTakeFirst();
        if (offer === undefined) {
          return;
        }
        await followStore(trx, groupId, storeId);
        return await trx
          .updateTable("friendGroups")
          .set({ storeId, demandFrom: dayFromNow(DEMAND_NOTICE_DAYS) })
          .where("id", "=", groupId)
          .where("storeId", "is", null)
          .returningAll()
          .executeTakeFirst();
      });
    },
  };
}

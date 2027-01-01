import type { DisplayLocale } from "@openrift/shared/types/api/preferences";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { resolveDisplayLocale } from "../../../lib/display-locale.js";
import type { StoreAccount } from "./store-accounts.js";
import type { StorePageRow } from "./store-pages.js";

export interface StoreGroupRef {
  id: string;
  slug: string;
  name: string;
}

export interface SaleLine {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
}

export interface StoreRequestDetailRow {
  tradeId: string;
  condition: string | null;
  priceCents: number | null;
  staffName: string | null;
}

export interface ViewerSaleRequestRow extends SaleLine {
  status: "pending" | "reserved";
  quantity: number;
}

export interface ViewerOfferRow {
  entryId: string | null;
  status: "pending" | "reserved";
  quantity: number;
}

export interface StoreRequestNoticeRow {
  id: string;
  storeId: string;
  storeSlug: string;
  storeName: string;
  printingId: string;
  quantity: number;
  condition: string | null;
  priceCents: number | null;
  createdAt: Date;
  currency: string | null;
  isSale: boolean;
  playerUserId: string;
  event: "request" | "cancelled";
}

export interface StoreTradeRef {
  id: string;
  role: "giver" | "receiver";
  playerUserId: string | null;
  quantity: number;
  line: SaleLine;
}

export type StoreOnListsRow = Pick<
  StorePageRow,
  "id" | "slug" | "name" | "managedSince" | "proPaidUntil"
>;

export interface StoreMemberChoice {
  isShowingOnLists: boolean;
  isGettingStockEmails: boolean;
}

export interface StockNoticeRecipientRow {
  userId: string;
  email: string;
  name: string | null;
  displayLocale: DisplayLocale;
  storeId: string;
  storeSlug: string;
  storeName: string;
  managedSince: Date | null;
  proPaidUntil: string | null;
}

export function storeRequestsRepo(db: Kysely<Database>) {
  return {
    memberGroups(storeId: string, userId: string): Promise<StoreGroupRef[]> {
      return db
        .selectFrom("friendGroups as g")
        .innerJoin("friendGroupMembers as m", "m.groupId", "g.id")
        .select(["g.id", "g.slug", "g.name"])
        .where("g.storeId", "=", storeId)
        .where("m.userId", "=", userId)
        .orderBy("m.joinedAt")
        .orderBy("g.id")
        .execute();
    },

    shownOnListsOf(userId: string): Promise<StoreOnListsRow[]> {
      return db
        .selectFrom("friendGroupMembers as m")
        .innerJoin("friendGroups as g", "g.id", "m.groupId")
        .innerJoin("stores as s", "s.id", "g.storeId")
        .innerJoin("storeAccounts as a", "a.storeId", "s.id")
        .leftJoin("storeMemberChoices as c", (join) =>
          join.onRef("c.storeId", "=", "s.id").onRef("c.userId", "=", "m.userId"),
        )
        .select(["s.id", "s.slug", "s.name", "s.managedSince", "s.proPaidUntil"])
        .distinct()
        .where("m.userId", "=", userId)
        .where((eb) =>
          eb.or([eb("c.isShowingOnLists", "is", null), eb("c.isShowingOnLists", "=", true)]),
        )
        .where("m.isStoreStaff", "=", false)
        .where("s.isHidden", "=", false)
        .where("s.orgId", "is not", null)
        .orderBy("s.name")
        .orderBy("s.id")
        .execute();
    },

    /** One row per member and store the member asked for emails about, staff and hidden stores left out. */
    async stockNoticeRecipients(): Promise<StockNoticeRecipientRow[]> {
      const rows = await db
        .selectFrom("friendGroupMembers as m")
        .innerJoin("friendGroups as g", "g.id", "m.groupId")
        .innerJoin("stores as s", "s.id", "g.storeId")
        .innerJoin("users as u", "u.id", "m.userId")
        .innerJoin("storeMemberChoices as c", (join) =>
          join.onRef("c.storeId", "=", "s.id").onRef("c.userId", "=", "m.userId"),
        )
        .leftJoin("userPreferences as up", "up.userId", "u.id")
        .select([
          "u.id as userId",
          "u.email",
          "u.name",
          sql<string | null>`up.data ->> 'displayLocale'`.as("displayLocale"),
          "s.id as storeId",
          "s.slug as storeSlug",
          "s.name as storeName",
          "s.managedSince",
          "s.proPaidUntil",
        ])
        .distinct()
        .where("c.isGettingStockEmails", "=", true)
        .where("c.isShowingOnLists", "=", true)
        .where("m.isStoreStaff", "=", false)
        .where("u.emailVerified", "=", true)
        .where("s.isHidden", "=", false)
        .where("s.orgId", "is not", null)
        .where(
          sql<boolean>`coalesce(up.data -> 'emailNotifications' ->> 'storeStock', 'true') <> 'false'`,
        )
        .orderBy("u.id")
        .orderBy("s.name")
        .orderBy("s.id")
        .execute();
      return rows.map((row) => ({
        ...row,
        displayLocale: resolveDisplayLocale(row.displayLocale),
      }));
    },

    async memberChoice(userId: string, storeId: string): Promise<StoreMemberChoice> {
      const row = await db
        .selectFrom("storeMemberChoices")
        .select(["isShowingOnLists", "isGettingStockEmails"])
        .where("userId", "=", userId)
        .where("storeId", "=", storeId)
        .executeTakeFirst();
      return row ?? { isShowingOnLists: true, isGettingStockEmails: false };
    },

    async setMemberChoice(
      userId: string,
      storeId: string,
      choice: Partial<StoreMemberChoice>,
    ): Promise<void> {
      await db
        .insertInto("storeMemberChoices")
        .values({ userId, storeId, ...choice })
        .onConflict((oc) => oc.columns(["userId", "storeId"]).doUpdateSet(choice))
        .execute();
    },

    async stopStockEmailsOfOtherStores(userId: string, storeId: string): Promise<void> {
      await db
        .updateTable("storeMemberChoices")
        .set({ isGettingStockEmails: false })
        .where("userId", "=", userId)
        .where("storeId", "<>", storeId)
        .execute();
    },

    async conditionLabels(): Promise<Map<string, string>> {
      const rows = await db.selectFrom("conditions").select(["slug", "label"]).execute();
      return new Map(rows.map((row) => [row.slug, row.label]));
    },

    groupsSharedWithAccount(viewerId: string, accountUserId: string): Promise<StoreGroupRef[]> {
      return db
        .selectFrom("storeAccounts as a")
        .innerJoin("friendGroups as g", "g.storeId", "a.storeId")
        .innerJoin("friendGroupMembers as m", "m.groupId", "g.id")
        .select(["g.id", "g.slug", "g.name"])
        .where("a.userId", "=", accountUserId)
        .where("m.userId", "=", viewerId)
        .orderBy(sql`lower(g.name)`)
        .orderBy("g.id")
        .execute();
    },

    async staffUserIds(storeId: string): Promise<string[]> {
      const rows = await db
        .selectFrom("stores as s")
        .innerJoin("organizationMembers as om", "om.orgId", "s.orgId")
        .select("om.userId")
        .where("s.id", "=", storeId)
        .where("om.role", "in", ["owner", "manager"])
        .orderBy("om.userId")
        .execute();
      return rows.map((row) => row.userId);
    },

    /** Copies for sale on one line of the list that no trade holds, those listed longest first. */
    async freeCopiesForSale(account: StoreAccount, line: SaleLine): Promise<string[]> {
      const { rows } = await sql<{ id: string }>`
        select cp.id
          from list_entries e join copies cp on cp.id = e.copy_id
         where e.list_id = ${account.sellListId}::uuid
           and cp.printing_id = ${line.printingId}::uuid
           and cp.condition is not distinct from ${line.condition}
           and e.price_absolute_cents is not distinct from ${line.priceCents}
           and not exists (select 1 from card_trade_copies p where p.copy_id = cp.id)
         order by e.created_at, cp.id
      `.execute(db);
      return rows.map((row) => row.id);
    },

    /** Whether a pending request asks for more copies than its line of the list still has free. */
    async hasUnfillableSaleRequest(account: StoreAccount): Promise<boolean> {
      const { rows } = await sql`
        select 1
          from card_trades t
         where t.giver_user_id = ${account.userId} and t.status = 'pending'
           and t.quantity > (
             select count(*)
               from list_entries e join copies cp on cp.id = e.copy_id
              where e.list_id = ${account.sellListId}::uuid
                and cp.printing_id = t.printing_id
                and cp.condition is not distinct from t.store_condition
                and e.price_absolute_cents is not distinct from t.store_price_cents
                and not exists (select 1 from card_trade_copies p where p.copy_id = cp.id)
           )
         limit 1
      `.execute(db);
      return rows.length > 0;
    },

    /** The member's oldest wish that this printing fills, by hand-added entries only. */
    async wishFor(
      userId: string,
      printingId: string,
      cardIds: readonly string[],
    ): Promise<{ id: string; quantity: number; cardId: string | null } | undefined> {
      return await db
        .selectFrom("listEntries as e")
        .innerJoin("lists as l", "l.id", "e.listId")
        .select(["e.id", "e.quantity", "e.cardId"])
        .where("l.userId", "=", userId)
        .where("l.intent", "=", "wish")
        .where((eb) =>
          eb.or([
            eb("e.printingId", "=", printingId),
            ...(cardIds.length > 0 ? [eb("e.cardId", "in", [...cardIds])] : []),
          ]),
        )
        .orderBy((eb) => eb.case().when("e.printingId", "is not", null).then(0).else(1).end())
        .orderBy("e.createdAt")
        .orderBy("e.id")
        .limit(1)
        .executeTakeFirst();
    },

    async frontCardId(printingId: string): Promise<string | undefined> {
      const row = await db
        .selectFrom("printings as p")
        .innerJoin("faces as f", "f.id", "p.face1Id")
        .select("f.cardId")
        .where("p.id", "=", printingId)
        .executeTakeFirst();
      return row?.cardId;
    },

    async setLine(
      tradeId: string,
      line: { condition: string | null; priceCents: number | null },
    ): Promise<void> {
      await db
        .updateTable("cardTrades")
        .set({ storeCondition: line.condition, storePriceCents: line.priceCents })
        .where("id", "=", tradeId)
        .execute();
    },

    async setStaffActor(tradeId: string, staffUserId: string): Promise<void> {
      await db
        .updateTable("cardTrades")
        .set({ storeStaffUserId: staffUserId })
        .where("id", "=", tradeId)
        .execute();
    },

    async details(tradeIds: readonly string[]): Promise<StoreRequestDetailRow[]> {
      if (tradeIds.length === 0) {
        return [];
      }
      return await db
        .selectFrom("cardTrades as t")
        .leftJoin("users as u", "u.id", "t.storeStaffUserId")
        .select([
          "t.id as tradeId",
          "t.storeCondition as condition",
          "t.storePriceCents as priceCents",
          "u.name as staffName",
        ])
        .where("t.id", "in", [...tradeIds])
        .execute();
    },

    async saleRequestsOf(accountUserId: string, viewerId: string): Promise<ViewerSaleRequestRow[]> {
      const rows = await db
        .selectFrom("cardTrades")
        .select([
          "printingId",
          "storeCondition as condition",
          "storePriceCents as priceCents",
          "status",
          "quantity",
        ])
        .where("giverUserId", "=", accountUserId)
        .where("receiverUserId", "=", viewerId)
        .where("status", "in", ["pending", "reserved"])
        .orderBy("createdAt")
        .execute();
      return rows.map((row) => ({
        ...row,
        status: row.status === "reserved" ? "reserved" : "pending",
      }));
    },

    /** The viewer's open offers, by the entry of the store's wanted cards each one answers. */
    async offersOf(accountUserId: string, viewerId: string): Promise<ViewerOfferRow[]> {
      const rows = await db
        .selectFrom("cardTrades")
        .select(["receiverWishEntryId as entryId", "status", "quantity"])
        .where("receiverUserId", "=", accountUserId)
        .where("giverUserId", "=", viewerId)
        .where("status", "in", ["pending", "reserved"])
        .orderBy("createdAt")
        .execute();
      return rows.map((row) => ({
        ...row,
        status: row.status === "reserved" ? "reserved" : "pending",
      }));
    },

    /** Requests no email has announced, and agreed requests the player cancelled since. */
    async unannounced(): Promise<StoreRequestNoticeRow[]> {
      const { rows } = await sql<StoreRequestNoticeRow>`
        select t.id, a.store_id, s.slug as store_slug, s.name as store_name,
               t.printing_id, t.quantity, c.label as condition,
               t.store_price_cents as price_cents, t.created_at, l.currency,
               (t.giver_user_id = a.user_id) as is_sale,
               (case when t.giver_user_id = a.user_id then t.receiver_user_id else t.giver_user_id end)
                 as player_user_id,
               (case when t.status = 'pending' then 'request' else 'cancelled' end) as event
          from card_trades t
          join store_accounts a on a.user_id in (t.giver_user_id, t.receiver_user_id)
          join stores s on s.id = a.store_id
          join lists l on l.id = a.sell_list_id
          left join conditions c on c.slug = t.store_condition
         where (t.status = 'pending' and t.request_email_sent_at is null and t.expires_at > now())
            or (t.status = 'cancelled' and t.accepted_at is not null
                and t.closed_email_sent_at is null
                and t.last_actor_user_id is not null and t.last_actor_user_id <> a.user_id)
         order by a.store_id, t.created_at, t.id
      `.execute(db);
      return rows;
    },

    async tradeOfAccount(
      tradeId: string,
      accountUserId: string,
    ): Promise<StoreTradeRef | undefined> {
      const row = await db
        .selectFrom("cardTrades")
        .select([
          "id",
          "giverUserId",
          "receiverUserId",
          "printingId",
          "quantity",
          "storeCondition",
          "storePriceCents",
        ])
        .where("id", "=", tradeId)
        .where((eb) =>
          eb.or([eb("giverUserId", "=", accountUserId), eb("receiverUserId", "=", accountUserId)]),
        )
        .executeTakeFirst();
      if (row === undefined) {
        return undefined;
      }
      const isGiver = row.giverUserId === accountUserId;
      return {
        id: row.id,
        role: isGiver ? "giver" : "receiver",
        playerUserId: isGiver ? row.receiverUserId : row.giverUserId,
        quantity: row.quantity,
        line: {
          printingId: row.printingId,
          condition: row.storeCondition,
          priceCents: row.storePriceCents,
        },
      };
    },
  };
}

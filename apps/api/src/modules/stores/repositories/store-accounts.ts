import { STORE_CARD_QUANTITY_MAX } from "@openrift/shared/contracts/store-cards";
import type { StoreCurrency, StoreListVisibility } from "@openrift/shared/types/api/store-cards";
import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoreAccountsTable } from "../../../db/tables/stores.js";

export type StoreAccount = Selectable<StoreAccountsTable>;

export type NewStoreAccount = Omit<
  StoreAccount,
  "createdAt" | "sellingVisibility" | "buyingVisibility"
>;

export interface SellingRow {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
  copyIds: string[];
  listedAt: Date;
}

export interface BuyingRow {
  id: string;
  cardId: string;
  printingId: string | null;
  quantity: number;
  priceCents: number | null;
  listedAt: Date;
}

export function storeAccountsRepo(db: Kysely<Database>) {
  return {
    /** Call inside a transaction, so that two people opening the page create one account. */
    async lockStore(storeId: string): Promise<void> {
      await db
        .selectFrom("stores")
        .select("id")
        .where("id", "=", storeId)
        .forNoKeyUpdate()
        .execute();
    },

    get(storeId: string): Promise<StoreAccount | undefined> {
      return db
        .selectFrom("storeAccounts")
        .selectAll()
        .where("storeId", "=", storeId)
        .executeTakeFirst();
    },

    /** The address cannot be guessed, and its reserved domain receives no mail. */
    async createUser(name: string): Promise<string> {
      const id = crypto.randomUUID();
      await db
        .insertInto("users")
        .values({ id, name, email: `store-${id}@stores.invalid`, isStore: true })
        .execute();
      return id;
    },

    async insert(account: NewStoreAccount): Promise<StoreAccount> {
      return await db
        .insertInto("storeAccounts")
        .values(account)
        .returningAll()
        .executeTakeFirstOrThrow();
    },

    async currencyOf(account: StoreAccount): Promise<string | null> {
      const row = await db
        .selectFrom("lists")
        .select("currency")
        .where("id", "=", account.sellListId)
        .executeTakeFirst();
      return row?.currency ?? null;
    },

    async setCurrency(account: StoreAccount, currency: StoreCurrency): Promise<void> {
      await db
        .updateTable("lists")
        .set({ currency })
        .where("id", "in", [account.sellListId, account.buyCardListId, account.buyPrintingListId])
        .execute();
    },

    async setVisibility(
      storeId: string,
      list: "selling" | "buying",
      visibility: StoreListVisibility,
    ): Promise<void> {
      await db
        .updateTable("storeAccounts")
        .set(
          list === "selling" ? { sellingVisibility: visibility } : { buyingVisibility: visibility },
        )
        .where("storeId", "=", storeId)
        .execute();
    },

    /** Whether the user is in one of the groups the store runs. */
    async isGroupMember(storeId: string, userId: string): Promise<boolean> {
      const row = await db
        .selectFrom("friendGroups as g")
        .innerJoin("friendGroupMembers as m", "m.groupId", "g.id")
        .select("g.id")
        .where("g.storeId", "=", storeId)
        .where("m.userId", "=", userId)
        .limit(1)
        .executeTakeFirst();
      return row !== undefined;
    },

    /** One row for each printing, condition and price, those listed longest first. */
    async selling(account: StoreAccount): Promise<SellingRow[]> {
      const { rows } = await sql<SellingRow>`
        select cp.printing_id, cp.condition, e.price_absolute_cents as price_cents,
               array_agg(cp.id order by e.created_at, cp.id) as copy_ids,
               min(e.created_at) as listed_at
          from list_entries e join copies cp on cp.id = e.copy_id
         where e.list_id = ${account.sellListId}::uuid
         group by 1, 2, 3
         order by listed_at, cp.printing_id
      `.execute(db);
      return rows;
    },

    async buying(account: StoreAccount): Promise<BuyingRow[]> {
      const { rows } = await sql<BuyingRow>`
        select e.id, coalesce(e.card_id, pf.card_id) as card_id, e.printing_id, e.quantity,
               e.price_absolute_cents as price_cents, e.created_at as listed_at
          from list_entries e
          left join lateral (
            select f.card_id from printings p join faces f on f.id = p.face1_id
             where p.id = e.printing_id
          ) pf on true
         where e.list_id in (${account.buyCardListId}::uuid, ${account.buyPrintingListId}::uuid)
         order by e.created_at, e.id
      `.execute(db);
      return rows;
    },

    async countForSale(account: StoreAccount, printingId: string): Promise<number> {
      const row = await db
        .selectFrom("listEntries as e")
        .innerJoin("copies as cp", "cp.id", "e.copyId")
        .select((eb) => eb.cast<number>(eb.fn.countAll(), "integer").as("count"))
        .where("e.listId", "=", account.sellListId)
        .where("cp.printingId", "=", printingId)
        .executeTakeFirstOrThrow();
      return row.count;
    },

    async areForSale(account: StoreAccount, copyIds: readonly string[]): Promise<boolean> {
      const wanted = [...new Set(copyIds)];
      const rows = await db
        .selectFrom("listEntries")
        .select("copyId")
        .where("listId", "=", account.sellListId)
        .where("copyId", "in", wanted)
        .execute();
      return rows.length === wanted.length;
    },

    async priceCopies(
      account: StoreAccount,
      copyIds: readonly string[],
      priceCents: number | null,
    ): Promise<number> {
      const result = await db
        .updateTable("listEntries")
        .set({
          pricePref: priceCents === null ? null : "absolute",
          priceAbsoluteCents: priceCents,
        })
        .where("listId", "=", account.sellListId)
        .where("copyId", "in", [...copyIds])
        .executeTakeFirst();
      return Number(result.numUpdatedRows);
    },

    /** Adds to the quantity when the store wants the card already; a null price keeps the price it has. */
    async addWanted(
      account: StoreAccount,
      target: { cardId: string } | { printingId: string },
      quantity: number,
      priceCents: number | null,
    ): Promise<void> {
      const isCard = "cardId" in target;
      const column = isCard ? "cardId" : "printingId";
      const price =
        priceCents === null
          ? {}
          : { pricePref: "absolute" as const, priceAbsoluteCents: priceCents };
      await db
        .insertInto("listEntries")
        .values({
          listId: isCard ? account.buyCardListId : account.buyPrintingListId,
          userId: account.userId,
          kind: isCard ? "card" : "printing",
          ...target,
          quantity,
          ...price,
        })
        .onConflict((oc) =>
          oc
            .columns(["listId", column])
            .where(column, "is not", null)
            .doUpdateSet({
              quantity: sql<number>`least(list_entries.quantity + excluded.quantity, ${STORE_CARD_QUANTITY_MAX})`,
              ...price,
            }),
        )
        .execute();
    },

    async updateWanted(
      account: StoreAccount,
      entryId: string,
      changes: { quantity?: number; priceCents?: number | null },
    ): Promise<boolean> {
      const { quantity, priceCents } = changes;
      const result = await db
        .updateTable("listEntries")
        .set({
          ...(quantity !== undefined && { quantity }),
          ...(priceCents !== undefined && {
            pricePref: priceCents === null ? null : ("absolute" as const),
            priceAbsoluteCents: priceCents,
          }),
        })
        .where("id", "=", entryId)
        .where("listId", "in", [account.buyCardListId, account.buyPrintingListId])
        .executeTakeFirst();
      return result.numUpdatedRows > 0n;
    },

    async deleteWanted(account: StoreAccount, entryId: string): Promise<boolean> {
      const result = await db
        .deleteFrom("listEntries")
        .where("id", "=", entryId)
        .where("listId", "in", [account.buyCardListId, account.buyPrintingListId])
        .executeTakeFirst();
      return result.numDeletedRows > 0n;
    },

    async cardExists(cardId: string): Promise<boolean> {
      const row = await db
        .selectFrom("cards")
        .select("id")
        .where("id", "=", cardId)
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}

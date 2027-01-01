import { STORE_CARD_QUANTITY_MAX } from "@openrift/shared/contracts/store-cards";
import type { StoreCurrency, StoreListVisibility } from "@openrift/shared/types/api/store-cards";
import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { StoreAccountsTable } from "../../../db/tables/stores.js";
import { keyBatches, rowBatches } from "../../../lib/bind-batches.js";

export type StoreAccount = Selectable<StoreAccountsTable>;

export type NewStoreAccount = Omit<
  StoreAccount,
  "createdAt" | "sellingVisibility" | "buyingVisibility"
>;

export interface NewSellingRow {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
  quantity: number;
  listedAt: Date;
}

export interface SellingRow {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
  copyIds: string[];
  listedAt: Date;
}

export interface WantedLine {
  target: { cardId: string } | { printingId: string };
  quantity: number;
  priceCents: number | null;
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

    /** One row for each printing, condition and price, those listed longest first. */
    async selling(account: StoreAccount, only?: "unreserved"): Promise<SellingRow[]> {
      const unreserved =
        only === undefined
          ? sql``
          : sql`and not exists (select 1 from card_trade_copies p where p.copy_id = cp.id)`;
      const { rows } = await sql<SellingRow>`
        select cp.printing_id, cp.condition, e.price_absolute_cents as price_cents,
               array_agg(cp.id order by e.created_at, cp.id) as copy_ids,
               min(e.created_at) as listed_at
          from list_entries e join copies cp on cp.id = e.copy_id
         where e.list_id = ${account.sellListId}::uuid ${unreserved}
         group by 1, 2, 3
         order by listed_at, cp.printing_id
      `.execute(db);
      return rows;
    },

    /**
     * The lines first put up within `(since, until]` that still have a free copy. A line's age
     * counts its reserved copies, so a copy added to a line that is spoken for is not a new line.
     */
    async sellingListedBetween(
      account: StoreAccount,
      since: Date,
      until: Date,
    ): Promise<NewSellingRow[]> {
      const { rows } = await sql<NewSellingRow>`
        select cp.printing_id, cp.condition, e.price_absolute_cents as price_cents,
               (count(*) filter (where p.copy_id is null))::int as quantity,
               min(e.created_at) as listed_at
          from list_entries e join copies cp on cp.id = e.copy_id
          left join (select distinct copy_id from card_trade_copies) p on p.copy_id = cp.id
         where e.list_id = ${account.sellListId}::uuid
         group by 1, 2, 3
        having min(e.created_at) > ${since} and min(e.created_at) <= ${until}
           and count(*) filter (where p.copy_id is null) > 0
         order by min(e.created_at), cp.printing_id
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

    /** Also true for a copy that has been sold or removed since. */
    async wasEverListed(account: StoreAccount, copyId: string): Promise<boolean> {
      const row = await db
        .selectFrom("collectionEvents")
        .select("id")
        .where("copyId", "=", copyId)
        .where("action", "=", "added")
        .where("toCollectionId", "=", account.stockCollectionId)
        .limit(1)
        .executeTakeFirst();
      return row !== undefined;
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

    /** Every copy at its own price, in one statement for each batch. */
    async repriceCopies(
      account: StoreAccount,
      changes: readonly { copyIds: readonly string[]; priceCents: number | null }[],
    ): Promise<void> {
      const copies = changes.flatMap(({ copyIds, priceCents }) =>
        copyIds.map((copyId) => ({ copyId, priceCents })),
      );
      for (const batch of keyBatches(copies)) {
        await sql`
          update list_entries e
             set price_pref = case when c.cents is null then null else 'absolute' end,
                 price_absolute_cents = c.cents
            from unnest(
                   ${batch.map((copy) => copy.copyId)}::uuid[],
                   ${batch.map((copy) => copy.priceCents)}::int[]
                 ) as c(copy_id, cents)
           where e.list_id = ${account.sellListId}::uuid and e.copy_id = c.copy_id
        `.execute(db);
      }
    },

    /** Leaves the copies; deleting those first would remove the entries one statement at a time. */
    async deleteForSale(account: StoreAccount, copyIds: readonly string[]): Promise<void> {
      for (const ids of keyBatches(copyIds)) {
        await db
          .deleteFrom("listEntries")
          .where("listId", "=", account.sellListId)
          .where("copyId", "in", ids)
          .execute();
      }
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

    /**
     * `add` adds to the quantity of a card the store wants already, and a null price keeps the
     * price it has; `replace` sets both. Every card or version may appear only once.
     */
    async putWanted(
      account: StoreAccount,
      lines: readonly WantedLine[],
      mode: "add" | "replace",
    ): Promise<void> {
      const sum = sql<number>`least(list_entries.quantity + excluded.quantity, ${STORE_CARD_QUANTITY_MAX})`;
      for (const column of ["cardId", "printingId"] as const) {
        const rows = lines
          .filter((line) => column in line.target)
          .map(({ target, quantity, priceCents }) => ({
            listId: column === "cardId" ? account.buyCardListId : account.buyPrintingListId,
            userId: account.userId,
            kind: column === "cardId" ? ("card" as const) : ("printing" as const),
            ...target,
            quantity,
            pricePref: priceCents === null ? null : ("absolute" as const),
            priceAbsoluteCents: priceCents,
          }));
        for (const batch of rowBatches(rows)) {
          await db
            .insertInto("listEntries")
            .values(batch)
            .onConflict((oc) =>
              oc
                .columns(["listId", column])
                .where(column, "is not", null)
                .doUpdateSet((eb) =>
                  mode === "replace"
                    ? {
                        quantity: eb.ref("excluded.quantity"),
                        pricePref: eb.ref("excluded.pricePref"),
                        priceAbsoluteCents: eb.ref("excluded.priceAbsoluteCents"),
                      }
                    : {
                        quantity: sum,
                        pricePref: eb.fn.coalesce("excluded.pricePref", "listEntries.pricePref"),
                        priceAbsoluteCents: eb.fn.coalesce(
                          "excluded.priceAbsoluteCents",
                          "listEntries.priceAbsoluteCents",
                        ),
                      },
                ),
            )
            .execute();
        }
      }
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

    async deleteWanted(account: StoreAccount, entryIds: readonly string[]): Promise<number> {
      let deleted = 0;
      for (const ids of keyBatches(entryIds)) {
        const result = await db
          .deleteFrom("listEntries")
          .where("id", "in", ids)
          .where("listId", "in", [account.buyCardListId, account.buyPrintingListId])
          .executeTakeFirst();
        deleted += Number(result.numDeletedRows);
      }
      return deleted;
    },

    async knownCards(cardIds: readonly string[]): Promise<Set<string>> {
      const known = new Set<string>();
      for (const ids of keyBatches([...new Set(cardIds)])) {
        const rows = await db.selectFrom("cards").select("id").where("id", "in", ids).execute();
        for (const row of rows) {
          known.add(row.id);
        }
      }
      return known;
    },
  };
}

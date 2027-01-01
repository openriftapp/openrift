import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { keyBatches } from "../../../lib/bind-batches.js";
import type { StoreAccount } from "./store-accounts.js";

/** One printing as a store's own system names it, by its first face. */
export interface VersionRow {
  printingId: string;
  cardId: string;
  shortCode: string;
  finish: string;
  language: string;
  artVariant: string;
  markerSlugs: string[];
  isSigned: boolean;
  size: string;
}

export interface HeldLine {
  printingId: string;
  condition: string | null;
  priceCents: number | null;
  quantity: number;
}

const VERSION_COLUMNS = [
  "p.id as printingId",
  "f.cardId",
  "f.shortCode",
  "f.finish",
  "f.language",
  "f.artVariant",
  "f.markerSlugs",
  "f.isSigned",
  "p.size",
] as const;

export function storeListSyncRepo(db: Kysely<Database>) {
  const versions = () =>
    db.selectFrom("printings as p").innerJoin("faces as f", "f.id", "p.face1Id");

  return {
    accountOfUser(userId: string): Promise<StoreAccount | undefined> {
      return db
        .selectFrom("storeAccounts")
        .selectAll()
        .where("userId", "=", userId)
        .executeTakeFirst();
    },

    /** `codes` in upper case. */
    async versionsByCode(codes: readonly string[]): Promise<VersionRow[]> {
      const rows: VersionRow[] = [];
      for (const batch of keyBatches([...new Set(codes)])) {
        rows.push(
          ...(await versions()
            .select(VERSION_COLUMNS)
            .where(sql<string>`upper(f.short_code)`, "in", batch)
            .execute()),
        );
      }
      return rows;
    },

    async versionsById(printingIds: readonly string[]): Promise<VersionRow[]> {
      const rows: VersionRow[] = [];
      for (const batch of keyBatches([...new Set(printingIds)])) {
        rows.push(
          ...(await versions().select(VERSION_COLUMNS).where("p.id", "in", batch).execute()),
        );
      }
      return rows;
    },

    /** The code a card is named by when any version of it is meant: the lowest of its versions. */
    async codeOfCards(cardIds: readonly string[]): Promise<Map<string, string>> {
      const codes = new Map<string, string>();
      for (const batch of keyBatches([...new Set(cardIds)])) {
        const rows = await versions()
          .select(["f.cardId", sql<string>`min(f.short_code)`.as("shortCode")])
          .where("f.cardId", "in", batch)
          .groupBy("f.cardId")
          .execute();
        for (const row of rows) {
          codes.set(row.cardId, row.shortCode);
        }
      }
      return codes;
    },

    /** Copies for sale that an accepted request is waiting for. */
    async reservedCopyIds(account: StoreAccount): Promise<Set<string>> {
      const rows = await db
        .selectFrom("listEntries as e")
        .innerJoin("cardTradeCopies as p", "p.copyId", "e.copyId")
        .select("p.copyId")
        .distinct()
        .where("e.listId", "=", account.sellListId)
        .execute();
      return new Set(rows.map((row) => row.copyId));
    },

    /**
     * What each line must keep for sale: its reserved copies and the largest open request,
     * never more than the line holds.
     */
    async heldLines(account: StoreAccount): Promise<HeldLine[]> {
      const { rows } = await sql<HeldLine>`
        with listed as (
          select cp.printing_id, cp.condition, e.price_absolute_cents as price_cents,
                 count(distinct cp.id) as copies, count(distinct p.copy_id) as reserved
            from list_entries e
            join copies cp on cp.id = e.copy_id
            left join card_trade_copies p on p.copy_id = cp.id
           where e.list_id = ${account.sellListId}::uuid
           group by 1, 2, 3
        ), pending as (
          select t.printing_id, t.store_condition as condition,
                 t.store_price_cents as price_cents, max(t.quantity) as quantity
            from card_trades t
           where t.giver_user_id = ${account.userId} and t.status = 'pending'
           group by 1, 2, 3
        )
        select l.printing_id, l.condition, l.price_cents,
               least(l.copies, l.reserved + coalesce(pd.quantity, 0))::int as quantity
          from listed l
          left join pending pd
            on pd.printing_id = l.printing_id
           and pd.condition is not distinct from l.condition
           and pd.price_cents is not distinct from l.price_cents
         where l.reserved + coalesce(pd.quantity, 0) > 0
      `.execute(db);
      return rows;
    },
  };
}

import type { OwnedCopyRow } from "@openrift/shared/list-rule-eval";
import type { CopyLink } from "@openrift/shared/types/api/collection";
import type { Insertable, Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { CopiesTable } from "../../../db/tables/collections.js";
import {
  cardTypesColumn,
  currentSafeXid,
  inTransaction,
  keysetCursorPredicate,
  notPinnedToLoan,
  notReservedByTrade,
  joinPublicFaceImage,
  pairedCardName,
  pairedSideCard,
  selectCopyWithCard,
} from "../../../repositories/query-helpers.js";

/**
 * Slim copy row — printing details are resolved client-side from the catalog.
 * `groupId` is the owning group of the copy's collection (null for personal
 * collections); the client uses it to keep group-owned copies out of personal
 * "owned" totals while still showing them inside the group collection.
 */
type CopyRow = Pick<
  Selectable<CopiesTable>,
  | "id"
  | "printingId"
  | "collectionId"
  | "createdAt"
  | "condition"
  | "grader"
  | "grade"
  | "notesPublic"
  | "notesPrivate"
  | "isAltered"
  | "isProxy"
  | "links"
> & {
  groupId: string | null;
  /** True when the copy is out on a live loan. */
  onLoan: boolean;
  /** True when the copy is pinned to a live outgoing trade: still owned, but reserved. */
  reserved: boolean;
};

type CopyMetadataRow = Pick<
  Selectable<CopiesTable>,
  | "id"
  | "printingId"
  | "collectionId"
  | "condition"
  | "grader"
  | "grade"
  | "notesPublic"
  | "notesPrivate"
  | "isAltered"
  | "isProxy"
  | "links"
> & { collectionName: string };

const COPY_METADATA_COLUMNS = [
  "cp.condition",
  "cp.grader",
  "cp.grade",
  "cp.notesPublic",
  "cp.notesPrivate",
  "cp.isAltered",
  "cp.isProxy",
  "cp.links",
] as const;

/**
 * Deck-building availability of a joined `collections as col` (with the
 * viewer's `collection_deckbuilding_prefs as pref` left-joined): personal
 * collections default on, group collections are opt-in per member. A deck's
 * home collection (`exemptCollectionId`) counts for that deck even when the
 * collection is excluded, because the deck physically lives in that box.
 */
function deckbuildingAvailableSql(exemptCollectionId?: string) {
  const base = sql<boolean>`coalesce(pref.is_available, col.group_id is null)`;
  if (exemptCollectionId === undefined) {
    return base;
  }
  return sql<boolean>`(${base} or col.id = ${exemptCollectionId})`;
}

export interface LockedCopyCounts {
  total: Map<string, number>;
  excludedByCollection: Map<string, Map<string, number>>;
}

/**
 * Copy ownership is derived from the collection (personal collections set
 * user_id, group collections set group_id) — copies carry no owner column of
 * their own. Visibility therefore keys off collection access: a viewer sees a
 * copy if they personally own its collection or are a member of its group.
 */
export function copiesRepo(db: Kysely<Database>) {
  function deckbuildingCopies(userId: string) {
    return db
      .selectFrom("copies as cp")
      .innerJoin("collections as col", "col.id", "cp.collectionId")
      .innerJoin("printingSidesOrdered as p", "p.printingId", "cp.printingId")
      .leftJoin("friendGroupMembers as gm", (join) =>
        join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
      )
      .leftJoin("collectionDeckbuildingPrefs as pref", (join) =>
        join.onRef("pref.collectionId", "=", "col.id").on("pref.userId", "=", userId),
      )
      .where("cp.isProxy", "=", false);
  }

  return {
    /** Every collection the user can read copies from, empty ones included. */
    async accessibleCollectionIds(userId: string): Promise<string[]> {
      const rows = await db
        .selectFrom("collections as col")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        .select("col.id")
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .execute();
      return rows.map((row) => row.id);
    },

    /** When `limit` is provided, fetches `limit + 1` rows to detect `hasMore`. */
    listForAccessibleCollections(
      userId: string,
      limit?: number,
      cursor?: string,
    ): Promise<CopyRow[]> {
      let query = db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        // UNIQUE copy_id: a copy has at most one live loan, so this join can't multiply rows.
        .leftJoin("loanCopies as lc", "lc.copyId", "cp.id")
        // UNIQUE copy_id: a copy has at most one live trade.
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          "cp.createdAt",
          "col.groupId as groupId",
          ...COPY_METADATA_COLUMNS,
          sql<boolean>`(lc.copy_id is not null)`.as("onLoan"),
          sql<boolean>`(ctc.copy_id is not null)`.as("reserved"),
        ])
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .orderBy("cp.createdAt", "desc")
        .orderBy("cp.id");
      if (limit !== undefined) {
        query = query.limit(limit + 1);
      }
      if (cursor) {
        query = query.where(
          keysetCursorPredicate(cursor, {
            timeColumn: "cp.createdAt",
            idColumn: "cp.id",
            idDirection: "asc",
          }),
        );
      }
      return query.execute();
    },

    currentSafeXid(): Promise<string> {
      return currentSafeXid(db);
    },

    // `>= since` pairs with the exclusive `< safe` of the read that issued the
    // watermark: rows stamped exactly at it were withheld then and are due now.
    listChangedForAccessibleCollections(
      userId: string,
      sinceXid: string,
      safeXid: string,
      limit: number,
      after?: { xid: string; id: string },
    ): Promise<(CopyRow & { updatedXid: string })[]> {
      let query = db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        .leftJoin("loanCopies as lc", "lc.copyId", "cp.id")
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          "cp.createdAt",
          sql<string>`cp.updated_xid::text`.as("updatedXid"),
          "col.groupId as groupId",
          ...COPY_METADATA_COLUMNS,
          sql<boolean>`(lc.copy_id is not null)`.as("onLoan"),
          sql<boolean>`(ctc.copy_id is not null)`.as("reserved"),
        ])
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .where(sql<boolean>`cp.updated_xid >= ${sinceXid}::xid8`)
        .where(sql<boolean>`cp.updated_xid < ${safeXid}::xid8`)
        .orderBy(sql`cp.updated_xid`)
        .orderBy("cp.id")
        .limit(limit + 1);
      if (after !== undefined) {
        query = query.where(
          sql<boolean>`(cp.updated_xid, cp.id) > (${after.xid}::xid8, ${after.id}::uuid)`,
        );
      }
      return query.execute();
    },

    /** Reads the owner off the tombstone, so a deleted collection does not hide its own deletions. */
    deletionsSince(
      userId: string,
      sinceXid: string,
      safeXid: string,
      limit: number,
      after?: { xid: string; id: string },
    ): Promise<{ copyId: string; deletedXid: string }[]> {
      let query = db
        .selectFrom("copyDeletions as cd")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "cd.groupId").on("gm.userId", "=", userId),
        )
        .select(["cd.copyId", sql<string>`cd.deleted_xid::text`.as("deletedXid")])
        .where((eb) => eb.or([eb("cd.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .where(sql<boolean>`cd.deleted_xid >= ${sinceXid}::xid8`)
        .where(sql<boolean>`cd.deleted_xid < ${safeXid}::xid8`)
        .orderBy(sql`cd.deleted_xid`)
        .orderBy("cd.copyId")
        .limit(limit + 1);
      if (after !== undefined) {
        query = query.where(
          sql<boolean>`(cd.deleted_xid, cd.copy_id) > (${after.xid}::xid8, ${after.id}::uuid)`,
        );
      }
      return query.execute();
    },

    /** A watermark at or below this predates pruned tombstones and must take a full read. */
    async prunedThroughXid(): Promise<string> {
      const row = await db
        .selectFrom("copyDeletionSweep")
        .select(sql<string>`pruned_through_xid::text`.as("xid"))
        .executeTakeFirstOrThrow();
      return row.xid;
    },

    async purgeDeletionsOlderThan(cutoff: Date): Promise<number> {
      return await inTransaction(db, async (trx) => {
        // Must be raised before the rows are dropped, or a delta landing
        // between the two steps would miss them.
        const highest = await trx
          .selectFrom("copyDeletions")
          .select(sql<string | null>`max(deleted_xid)::text`.as("xid"))
          .where("deletedAt", "<", cutoff)
          .executeTakeFirst();
        const pruned = highest?.xid ?? null;
        if (pruned !== null) {
          await sql`
            update copy_deletion_sweep set pruned_through_xid = ${pruned}::xid8
              where pruned_through_xid < ${pruned}::xid8
          `.execute(trx);
        }
        const result = await trx
          .deleteFrom("copyDeletions")
          .where("deletedAt", "<", cutoff)
          .executeTakeFirst();
        return Number(result.numDeletedRows);
      });
    },

    existsForViewer(
      id: string,
      userId: string,
      personalOnly = false,
    ): Promise<Pick<Selectable<CopiesTable>, "id"> | undefined> {
      return db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        .select("cp.id")
        .where("cp.id", "=", id)
        .where((eb) =>
          personalOnly
            ? eb.and([eb("col.userId", "=", userId), eb("cp.isProxy", "=", false)])
            : eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]),
        )
        .executeTakeFirst();
    },

    async filterAccessibleByViewer(
      ids: readonly string[],
      userId: string,
      personalOnly = false,
    ): Promise<string[]> {
      if (ids.length === 0) {
        return [];
      }
      const rows = await db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        .select("cp.id")
        .where("cp.id", "in", ids)
        .where((eb) =>
          personalOnly
            ? eb.and([eb("col.userId", "=", userId), eb("cp.isProxy", "=", false)])
            : eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]),
        )
        .execute();
      return rows.map((row) => row.id);
    },

    /**
     * Authorization is the caller's responsibility (via
     * `collections.getAccessForUser`). When `limit` is provided, fetches
     * `limit + 1` rows to detect `hasMore`.
     */
    listForCollection(collectionId: string, limit?: number, cursor?: string): Promise<CopyRow[]> {
      let query = db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .leftJoin("loanCopies as lc", "lc.copyId", "cp.id")
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          "cp.createdAt",
          "col.groupId as groupId",
          ...COPY_METADATA_COLUMNS,
          sql<boolean>`(lc.copy_id is not null)`.as("onLoan"),
          sql<boolean>`(ctc.copy_id is not null)`.as("reserved"),
        ])
        .where("cp.collectionId", "=", collectionId)
        .orderBy("cp.createdAt", "desc")
        .orderBy("cp.id");
      if (limit !== undefined) {
        query = query.limit(limit + 1);
      }
      if (cursor) {
        query = query.where(
          keysetCursorPredicate(cursor, {
            timeColumn: "cp.createdAt",
            idColumn: "cp.id",
            idDirection: "asc",
          }),
        );
      }
      return query.execute();
    },

    async insertBatch(
      values: Insertable<CopiesTable>[],
    ): Promise<Omit<CopyRow, "groupId" | "createdAt">[]> {
      const rows = await db
        .insertInto("copies")
        .values(values)
        .onConflict((oc) => oc.column("id").doNothing())
        .returning([
          "id",
          "printingId",
          "collectionId",
          "condition",
          "grader",
          "grade",
          "notesPublic",
          "notesPrivate",
          "isAltered",
          "isProxy",
          "links",
        ])
        .execute();
      // A freshly inserted copy is never out on a loan.
      return rows.map((row) => ({ ...row, onLoan: false, reserved: false }));
    },

    async listByIdsInCollections(
      copyIds: readonly string[],
      collectionIds: readonly string[],
    ): Promise<Omit<CopyRow, "groupId" | "createdAt">[]> {
      if (copyIds.length === 0 || collectionIds.length === 0) {
        return [];
      }
      return await db
        .selectFrom("copies as cp")
        .leftJoin("loanCopies as lc", "lc.copyId", "cp.id")
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          ...COPY_METADATA_COLUMNS,
          sql<boolean>`(lc.copy_id is not null)`.as("onLoan"),
          sql<boolean>`(ctc.copy_id is not null)`.as("reserved"),
        ])
        .where("cp.id", "in", copyIds)
        .where("cp.collectionId", "in", collectionIds)
        .execute();
    },

    /**
     * Caller verified write access. `links` arrives as a plain `CopyLink[]`
     * and is handed to the jsonb column as-is — postgres.js serializes jsonb
     * parameters itself, and pre-stringifying one encodes it twice into a
     * jsonb string scalar.
     */
    async updateMetadataBatchById(
      copyIds: string[],
      patch: {
        condition?: string | null;
        grader?: string | null;
        grade?: number | null;
        notesPublic?: string | null;
        notesPrivate?: string | null;
        isAltered?: boolean;
        isProxy?: boolean;
        links?: CopyLink[];
      },
    ): Promise<void> {
      if (copyIds.length === 0) {
        return;
      }
      const set = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined),
      );
      if (Object.keys(set).length === 0) {
        return;
      }
      await db.updateTable("copies").set(set).where("id", "in", copyIds).execute();
    },

    /**
     * Not user-scoped: the viewer's right to touch a copy comes from
     * collection-level access (checked by the caller), not copy ownership.
     */
    listWithCollectionContext(copyIds: string[]): Promise<
      (Pick<Selectable<CopiesTable>, "id" | "printingId" | "collectionId"> & {
        collectionName: string;
      })[]
    > {
      if (copyIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .select(["cp.id", "cp.printingId", "cp.collectionId", "col.name as collectionName"])
        .where("cp.id", "in", copyIds)
        .execute();
    },

    /**
     * Takes a `FOR UPDATE` row lock on the given copies (within the caller's
     * transaction) and returns the ids that still exist. Reserve/dispose paths
     * lock the same rows before acting so they serialize on a shared resource:
     * a dispose can't delete a copy a concurrent trade-accept is reserving, and
     * a reserve sees a copy already gone. Callers must pin/delete only survivors.
     */
    async lockByIds(copyIds: string[]): Promise<string[]> {
      if (copyIds.length === 0) {
        return [];
      }
      const rows = await db
        .selectFrom("copies")
        .select("id")
        .where("id", "in", copyIds)
        .forUpdate()
        .execute();
      return rows.map((row) => row.id);
    },

    /**
     * Not user-scoped: like the other id-list reads here, the caller has
     * already established the right to see these copies (the trade paths
     * derive the ids from the giver's own shared supply).
     */
    listMetadataByIds(copyIds: readonly string[]): Promise<CopyMetadataRow[]> {
      if (copyIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          "col.name as collectionName",
          ...COPY_METADATA_COLUMNS,
        ])
        .where("cp.id", "in", copyIds)
        .execute();
    },

    /**
     * The user's own free copies of one printing. Free means neither out on a
     * live loan (physically absent) nor pinned to a live trade (committed
     * elsewhere) — the two exclusions the buildable counts use. Proxies are
     * never handed over in a trade.
     *
     * Personal collections only (`col.userId`): a copy sitting in a group
     * collection is not the user's alone to dispose of. Group *sharing* is not
     * a filter here, unlike the trade supply this complements — the settle
     * picker records which copy physically left, and that can be one out of a
     * binder the group never saw.
     */
    listFreePersonalMetadataForPrinting(
      userId: string,
      printingId: string,
    ): Promise<CopyMetadataRow[]> {
      return db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.collectionId",
          "col.name as collectionName",
          ...COPY_METADATA_COLUMNS,
        ])
        .where("cp.printingId", "=", printingId)
        .where("col.userId", "=", userId)
        .where("cp.isProxy", "=", false)
        .where(notPinnedToLoan)
        .where(notReservedByTrade)
        .execute();
    },

    /** Caller verified write access. */
    async moveBatchById(copyIds: string[], toCollectionId: string): Promise<void> {
      if (copyIds.length === 0) {
        return;
      }
      await db
        .updateTable("copies")
        .set({ collectionId: toCollectionId })
        .where("id", "in", copyIds)
        .execute();
    },

    /** Caller verified write access. */
    async deleteBatchById(copyIds: string[]): Promise<void> {
      if (copyIds.length === 0) {
        return;
      }
      await db.deleteFrom("copies").where("id", "in", copyIds).execute();
    },

    listInPersonalCollections(userId: string): Promise<
      (Pick<Selectable<CopiesTable>, "id" | "printingId" | "collectionId"> & {
        collectionName: string;
      })[]
    > {
      return db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .select(["cp.id", "cp.printingId", "cp.collectionId", "col.name as collectionName"])
        .where("col.userId", "=", userId)
        .execute();
    },

    /**
     * One statement with no ID list, so it can't hit parameter limits. Group
     * collections are untouched.
     */
    async deleteAllInPersonalCollections(userId: string): Promise<number> {
      const result = await db
        .deleteFrom("copies")
        .where("collectionId", "in", (eb) =>
          eb.selectFrom("collections").select("id").where("userId", "=", userId),
        )
        .executeTakeFirst();
      return Number(result.numDeletedRows);
    },

    /** Borrowed-in copies are added separately: they aren't copy rows, see `loansRepo.borrowedCountByCard`. */
    async buildableCountByCard(
      userId: string,
      exemptCollectionId?: string,
    ): Promise<Map<string, number>> {
      const rows = await deckbuildingCopies(userId)
        .select((eb) => [
          "p.cardId" as const,
          eb.cast<number>(eb.fn.count("cp.id").distinct(), "integer").as("count"),
        ])
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .where(deckbuildingAvailableSql(exemptCollectionId), "=", true)
        // A copy out on a live loan is physically absent.
        .where(notPinnedToLoan)
        // A copy reserved for a live outgoing trade is committed elsewhere.
        .where(notReservedByTrade)
        .groupBy("p.cardId")
        .execute();
      return new Map(rows.map((row) => [row.cardId, row.count]));
    },

    /**
     * Counts only copies {@link buildableCountByCard} excludes for collection reasons, so
     * callers can add the two without double counting. Loaned/trade-reserved copies stay excluded.
     */
    async buildableCountByCardForCollections(
      userId: string,
      collectionIds: readonly string[],
    ): Promise<Map<string, Map<string, number>>> {
      if (collectionIds.length === 0) {
        return new Map();
      }
      const rows = await deckbuildingCopies(userId)
        .select((eb) => [
          "cp.collectionId" as const,
          "p.cardId" as const,
          eb.cast<number>(eb.fn.count("cp.id").distinct(), "integer").as("count"),
        ])
        .where("cp.collectionId", "in", [...new Set(collectionIds)])
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        // Only the copies the general availability rule leaves out: everything
        // else is already in `buildableCountByCard`.
        .where(deckbuildingAvailableSql(), "=", false)
        .where(notPinnedToLoan)
        .where(notReservedByTrade)
        .groupBy(["cp.collectionId", "p.cardId"])
        .execute();
      const byCollection = new Map<string, Map<string, number>>();
      for (const row of rows) {
        const cards = byCollection.get(row.collectionId) ?? new Map<string, number>();
        cards.set(row.cardId, row.count);
        byCollection.set(row.collectionId, cards);
      }
      return byCollection;
    },

    /**
     * The deck editor's "locked" copies: loaned, trade-reserved, or personal in an excluded collection.
     * `excludedByCollection` holds the last kind only, which a deck's own box unlocks.
     */
    async lockedCountByCard(userId: string): Promise<LockedCopyCounts> {
      const rows = await db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .innerJoin("printingSidesOrdered as p", "p.printingId", "cp.printingId")
        .leftJoin("friendGroupMembers as gm", (join) =>
          join.onRef("gm.groupId", "=", "col.groupId").on("gm.userId", "=", userId),
        )
        .leftJoin("collectionDeckbuildingPrefs as pref", (join) =>
          join.onRef("pref.collectionId", "=", "col.id").on("pref.userId", "=", userId),
        )
        // UNIQUE copy_id on both: a copy has at most one live loan and one live trade.
        .leftJoin("loanCopies as lc", "lc.copyId", "cp.id")
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select((eb) => [
          "cp.collectionId" as const,
          "p.cardId" as const,
          eb.or([eb("lc.copyId", "is not", null), eb("ctc.copyId", "is not", null)]).as("held"),
          eb.cast<number>(eb.fn.count("cp.id").distinct(), "integer").as("count"),
        ])
        .where((eb) => eb.or([eb("col.userId", "=", userId), eb("gm.userId", "=", userId)]))
        .where("cp.isProxy", "=", false)
        .where((eb) =>
          eb.or([
            eb("lc.copyId", "is not", null),
            eb("ctc.copyId", "is not", null),
            eb.and([eb(deckbuildingAvailableSql(), "=", false), eb("col.groupId", "is", null)]),
          ]),
        )
        .groupBy(["cp.collectionId", "p.cardId", "held"])
        .execute();
      const total = new Map<string, number>();
      const excludedByCollection = new Map<string, Map<string, number>>();
      for (const row of rows) {
        total.set(row.cardId, (total.get(row.cardId) ?? 0) + row.count);
        if (!row.held) {
          const cards = excludedByCollection.get(row.collectionId) ?? new Map<string, number>();
          cards.set(row.cardId, row.count);
          excludedByCollection.set(row.collectionId, cards);
        }
      }
      return { total, excludedByCollection };
    },

    /**
     * Copies in the user's own (personal) collections, with the metadata a
     * dynamic trade rule needs. Group-owned copies are excluded — a trade
     * list trades only what the user personally owns (mirrors the
     * `personalOnly` add path).
     *
     * `printingIds` narrows the read to the printings a rule set can actually
     * consult (`ownedCopyPrintingScope`). Without it this loads the owner's
     * *entire* collection on every rule expansion, which for a large collection
     * is tens of thousands of rows marshalled to be mostly discarded. An empty
     * array means the rules need no copies at all, so no query is issued.
     */
    ownedRowsForUser(userId: string, printingIds?: readonly string[]): Promise<OwnedCopyRow[]> {
      if (printingIds?.length === 0) {
        return Promise.resolve([]);
      }
      let query = db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .innerJoin("printingSidesOrdered as p", "p.printingId", "cp.printingId")
        // A copy is pinned to at most one live trade (UNIQUE copy_id), so
        // this join can't multiply rows. Its presence means the copy is
        // reserved.
        .leftJoin("cardTradeCopies as ctc", "ctc.copyId", "cp.id")
        .select([
          "cp.id as copyId",
          "cp.printingId as printingId",
          "p.cardId as cardId",
          "cp.collectionId as collectionId",
          "cp.condition",
          "cp.grader",
          "cp.grade",
          "cp.isAltered",
          "cp.isProxy",
          sql<boolean>`(ctc.copy_id is not null)`.as("reserved"),
        ])
        .distinct()
        .where("col.userId", "=", userId);
      if (printingIds !== undefined) {
        query = query.where("cp.printingId", "in", printingIds);
      }
      return query.execute();
    },

    /**
     * Aggregates a collection's copies into one tile-row per printing for the
     * share image. Ordered by quantity desc then name so the grid leads with
     * the deepest holdings, and capped (`cap`) so an oversized collection
     * can't force unbounded per-request work — only a dozen tiles are ever
     * drawn. The total distinct-printing count is queried separately so the
     * "+N more" tile stays accurate even when the row fetch is capped.
     */
    async collectionShareImageCards(
      collectionId: string,
      cap: number,
    ): Promise<{
      cards: { cardName: string; quantity: number; imageId: string | null }[];
      totalDistinct: number;
    }> {
      const rows = await selectCopyWithCard(db)
        .select((eb) => [
          "c.name as name",
          cardTypesColumn(),
          "c.tags as tags",
          pairedSideCard(),
          "pimg.id as imageId",
          eb.cast<number>(eb.fn.countAll(), "integer").as("quantity"),
        ])
        .where("cp.collectionId", "=", collectionId)
        .groupBy(["cp.printingId", "p.face2Id", "c.name", "mca.types", "c.tags", "pimg.id"])
        .orderBy((eb) => eb.fn.countAll(), "desc")
        .orderBy("c.name")
        .limit(cap)
        .execute();

      const distinct = await db
        .selectFrom("copies")
        .select(sql<number>`count(distinct printing_id)::int`.as("count"))
        .where("collectionId", "=", collectionId)
        .executeTakeFirstOrThrow();

      return {
        cards: rows.map((row) => ({
          cardName: pairedCardName(row),
          quantity: row.quantity,
          imageId: row.imageId,
        })),
        totalDistinct: distinct.count,
      };
    },

    /**
     * Printings without a rehosted front image never surface, so a slot
     * always renders.
     */
    coverPrintingsAcross(
      collectionIds: string[],
      limit: number,
    ): Promise<{ collectionId: string; printingId: string; imageId: string }[]> {
      if (collectionIds.length === 0) {
        return Promise.resolve([]);
      }
      // One row per (collection, printing) with its copy count; the image
      // joins are inner so imageless printings don't burn a cover slot.
      const perPrinting = joinPublicFaceImage(
        db.selectFrom("copies as cp").innerJoin("printings as p", "p.id", "cp.printingId"),
        "p.face1Id",
        { required: true },
      )
        .select([
          "cp.collectionId",
          "cp.printingId",
          "pimg.id as imageId",
          sql<number>`count(*)::int`.as("copyCount"),
          sql<Date>`max(cp.created_at)`.as("newestAt"),
        ])
        .where("cp.collectionId", "in", collectionIds)
        .groupBy(["cp.collectionId", "cp.printingId", "pimg.id"]);
      const ranked = db.selectFrom(perPrinting.as("per")).select([
        "per.collectionId",
        "per.printingId",
        "per.imageId",
        sql<number>`(row_number() over (
            partition by per.collection_id
            order by per.copy_count desc, per.newest_at desc, per.printing_id
          ))::int`.as("coverRank"),
      ]);
      return db
        .selectFrom(ranked.as("ranked"))
        .select(["ranked.collectionId", "ranked.printingId", "ranked.imageId"])
        .where("ranked.coverRank", "<=", limit)
        .orderBy("ranked.collectionId")
        .orderBy("ranked.coverRank")
        .execute();
    },
  };
}

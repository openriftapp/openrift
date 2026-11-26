import type { SubmissionImageEdit } from "@openrift/shared/contracts/card-submissions";
import type { Kysely, Selectable } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { SubmissionUploadsTable } from "../../../db/tables/candidates.js";
import { lockKey } from "../../../repositories/query-helpers.js";

type SubmissionUploadRow = Selectable<SubmissionUploadsTable>;

export function submissionUploadsRepo(db: Kysely<Database>) {
  return {
    /** Call inside a transaction: serializes one user's uploads so parallel requests see each other's rows. */
    async lockUser(userId: string): Promise<void> {
      await lockKey(db, `submission-uploads:${userId}`);
    },

    async recentWindowByUser(
      userId: string,
      since: Date,
    ): Promise<{ count: number; bytes: number; oldestAt: Date | null }> {
      const row = await db
        .selectFrom("submissionUploads")
        .select((eb) => [
          eb.fn.countAll<string>().as("count"),
          eb.fn.coalesce(eb.fn.sum<string>("bytes"), eb.lit(0)).as("bytes"),
          eb.fn.min("createdAt").as("oldestAt"),
        ])
        .where("userId", "=", userId)
        .where("createdAt", ">=", since)
        .executeTakeFirst();
      return {
        count: row ? Number(row.count) : 0,
        bytes: row ? Number(row.bytes) : 0,
        oldestAt: row?.oldestAt ?? null,
      };
    },

    async insert(row: {
      url: string;
      userId: string;
      width: number;
      height: number;
      bytes: number;
    }): Promise<void> {
      await db.insertInto("submissionUploads").values(row).execute();
    },

    async getByUrl(url: string): Promise<SubmissionUploadRow | null> {
      const row = await db
        .selectFrom("submissionUploads")
        .selectAll()
        .where("url", "=", url)
        .executeTakeFirst();
      return row ?? null;
    },

    async ownedByUser(userId: string, urls: readonly string[]): Promise<SubmissionUploadRow[]> {
      if (urls.length === 0) {
        return [];
      }
      return db
        .selectFrom("submissionUploads")
        .selectAll()
        .where("userId", "=", userId)
        .where("url", "in", urls)
        .execute();
    },

    async setEdit(url: string, edit: SubmissionImageEdit): Promise<void> {
      await db
        .updateTable("submissionUploads")
        .set({ quad: edit.quad, rotation: edit.rotation })
        .where("url", "=", url)
        .execute();
    },

    async deleteByUrls(urls: readonly string[]): Promise<void> {
      if (urls.length === 0) {
        return;
      }
      await db.deleteFrom("submissionUploads").where("url", "in", urls).execute();
    },
  };
}

import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE friend_group_members
      ADD COLUMN is_showing_store_on_lists boolean NOT NULL DEFAULT true
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE friend_group_members DROP COLUMN is_showing_store_on_lists`.execute(db);
}

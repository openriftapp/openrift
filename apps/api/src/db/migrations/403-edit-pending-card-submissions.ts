import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE card_submissions
    ADD COLUMN edit_revision integer NOT NULL DEFAULT 0,
    ADD COLUMN withdrawn_at timestamptz`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE card_submissions
    DROP COLUMN edit_revision,
    DROP COLUMN withdrawn_at`.execute(db);
}

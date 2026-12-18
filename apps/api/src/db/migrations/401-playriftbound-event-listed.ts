import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE playriftbound_events
      ADD COLUMN is_listed boolean NOT NULL DEFAULT true
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE playriftbound_events DROP COLUMN is_listed`.execute(db);
}

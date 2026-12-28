import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE stores
      ADD COLUMN is_hidden boolean NOT NULL DEFAULT false,
      ADD COLUMN is_address_hidden boolean NOT NULL DEFAULT false
  `.execute(db);
  await sql`
    CREATE INDEX idx_playloltcg_events_shop ON playloltcg_events USING btree (shop_id)
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP INDEX idx_playloltcg_events_shop`.execute(db);
  await sql`
    ALTER TABLE stores DROP COLUMN is_hidden, DROP COLUMN is_address_hidden
  `.execute(db);
}

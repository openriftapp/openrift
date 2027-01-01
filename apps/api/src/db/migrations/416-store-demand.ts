import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE friend_groups ADD COLUMN demand_from date`.execute(db);
  // Members who share lists already get a week to read the notice.
  await sql`
    UPDATE friend_groups SET demand_from = (now() AT TIME ZONE 'UTC')::date + 7
     WHERE store_id IS NOT NULL
  `.execute(db);
  await sql`
    CREATE TABLE store_usage (
      store_id uuid NOT NULL,
      day date NOT NULL,
      action text NOT NULL,
      count integer DEFAULT 1 NOT NULL,
      CONSTRAINT pk_store_usage PRIMARY KEY (store_id, day, action),
      CONSTRAINT fk_store_usage_store_id FOREIGN KEY (store_id)
        REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT chk_store_usage_action CHECK (action = ANY (ARRAY[
        'demand-open'::text, 'demand-export'::text, 'demand-offerers'::text,
        'demand-sell'::text, 'demand-buy'::text
      ])),
      CONSTRAINT chk_store_usage_count CHECK (count > 0)
    )
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE store_usage`.execute(db);
  await sql`ALTER TABLE friend_groups DROP COLUMN demand_from`.execute(db);
}

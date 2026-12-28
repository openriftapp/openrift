import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE store_distinctions (
      first_store_id uuid NOT NULL,
      second_store_id uuid NOT NULL,
      created_by_user_id text,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_store_distinctions PRIMARY KEY (first_store_id, second_store_id),
      CONSTRAINT fk_store_distinctions_first_store_id FOREIGN KEY (first_store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_distinctions_second_store_id FOREIGN KEY (second_store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_distinctions_created_by_user_id FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT chk_store_distinctions_order CHECK (first_store_id < second_store_id)
    )
  `.execute(db);
  await sql`
    CREATE INDEX idx_store_distinctions_second_store ON store_distinctions USING btree (second_store_id)
  `.execute(db);
  await sql`
    CREATE INDEX idx_store_distinctions_created_by ON store_distinctions USING btree (created_by_user_id)
  `.execute(db);
  await sql`CREATE INDEX idx_stores_name_lower ON stores USING btree (lower(name))`.execute(db);
  await sql`CREATE INDEX idx_stores_latitude ON stores USING btree (latitude)`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP INDEX idx_stores_name_lower`.execute(db);
  await sql`DROP INDEX idx_stores_latitude`.execute(db);
  await sql`DROP TABLE store_distinctions`.execute(db);
}

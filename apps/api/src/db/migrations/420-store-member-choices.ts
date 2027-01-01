import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE store_member_choices (
      user_id text NOT NULL,
      store_id uuid NOT NULL,
      is_showing_on_lists boolean NOT NULL DEFAULT true,
      is_getting_stock_emails boolean NOT NULL DEFAULT false,
      CONSTRAINT pk_store_member_choices PRIMARY KEY (user_id, store_id),
      CONSTRAINT fk_store_member_choices_user FOREIGN KEY (user_id)
        REFERENCES users (id) ON DELETE CASCADE,
      CONSTRAINT fk_store_member_choices_store FOREIGN KEY (store_id)
        REFERENCES stores (id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`CREATE INDEX idx_store_member_choices_store ON store_member_choices (store_id)`.execute(
    db,
  );
  await sql`
    INSERT INTO store_member_choices (user_id, store_id, is_showing_on_lists)
    SELECT DISTINCT m.user_id, g.store_id, false
      FROM friend_group_members m JOIN friend_groups g ON g.id = m.group_id
     WHERE g.store_id IS NOT NULL AND NOT m.is_showing_store_on_lists
  `.execute(db);
  await sql`ALTER TABLE friend_group_members DROP COLUMN is_showing_store_on_lists`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE friend_group_members
      ADD COLUMN is_showing_store_on_lists boolean NOT NULL DEFAULT true
  `.execute(db);
  await sql`
    UPDATE friend_group_members m SET is_showing_store_on_lists = false
      FROM friend_groups g, store_member_choices c
     WHERE g.id = m.group_id AND c.store_id = g.store_id AND c.user_id = m.user_id
       AND NOT c.is_showing_on_lists
  `.execute(db);
  await sql`DROP TABLE store_member_choices`.execute(db);
}

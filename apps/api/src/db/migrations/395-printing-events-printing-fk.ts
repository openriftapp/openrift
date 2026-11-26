import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    DELETE FROM printing_events e
    WHERE NOT EXISTS (SELECT 1 FROM printings p WHERE p.id = e.printing_id)
  `.execute(db);
  await sql`
    ALTER TABLE printing_events
      ADD CONSTRAINT fk_printing_events_printing_id
        FOREIGN KEY (printing_id) REFERENCES printings(id) ON DELETE CASCADE
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE printing_events DROP CONSTRAINT fk_printing_events_printing_id`.execute(db);
}

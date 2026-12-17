import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE playriftbound_event_standings
      ADD COLUMN legend_code text,
      ADD CONSTRAINT chk_playriftbound_event_standings_legend_code CHECK (legend_code <> '')
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE playriftbound_event_standings DROP COLUMN legend_code`.execute(db);
}

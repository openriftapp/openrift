import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE stores
      ADD COLUMN managed_since timestamp with time zone,
      ADD COLUMN pro_paid_until date
  `.execute(db);
  await sql`UPDATE stores SET managed_since = now() WHERE org_id IS NOT NULL`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE stores
      DROP COLUMN managed_since,
      DROP COLUMN pro_paid_until
  `.execute(db);
}

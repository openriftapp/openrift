import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE store_accounts
      ADD COLUMN selling_visibility text NOT NULL DEFAULT 'groups',
      ADD COLUMN buying_visibility text NOT NULL DEFAULT 'groups',
      ADD CONSTRAINT chk_store_accounts_selling_visibility
        CHECK (selling_visibility = ANY (ARRAY['private'::text, 'groups'::text, 'public'::text])),
      ADD CONSTRAINT chk_store_accounts_buying_visibility
        CHECK (buying_visibility = ANY (ARRAY['private'::text, 'groups'::text, 'public'::text]))
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE store_accounts
      DROP COLUMN selling_visibility,
      DROP COLUMN buying_visibility
  `.execute(db);
}

import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE copies ADD COLUMN is_proxy boolean NOT NULL DEFAULT false;
    ALTER TABLE collection_events ADD COLUMN is_proxy boolean NOT NULL DEFAULT false;

    CREATE FUNCTION mark_deleted_proxy_events() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE collection_events SET is_proxy = true WHERE copy_id = OLD.id;
      RETURN OLD;
    END;
    $$;

    CREATE TRIGGER trg_mark_deleted_proxy_events
      BEFORE DELETE ON copies FOR EACH ROW WHEN (OLD.is_proxy)
      EXECUTE FUNCTION mark_deleted_proxy_events();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER trg_mark_deleted_proxy_events ON copies;
    DROP FUNCTION mark_deleted_proxy_events();
    ALTER TABLE collection_events DROP COLUMN is_proxy;
    ALTER TABLE copies DROP COLUMN is_proxy;
  `.execute(db);
}

import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TRIGGER trg_touch_list_on_entry_change ON list_entries`.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION touch_list_on_entry_change() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        UPDATE lists SET updated_at = now()
         WHERE id IN (SELECT list_id FROM changed_entries);
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_touch_list_on_entry_insert
      AFTER INSERT ON list_entries REFERENCING NEW TABLE AS changed_entries
      FOR EACH STATEMENT EXECUTE FUNCTION touch_list_on_entry_change()
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_touch_list_on_entry_update
      AFTER UPDATE ON list_entries REFERENCING NEW TABLE AS changed_entries
      FOR EACH STATEMENT EXECUTE FUNCTION touch_list_on_entry_change()
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_touch_list_on_entry_delete
      AFTER DELETE ON list_entries REFERENCING OLD TABLE AS changed_entries
      FOR EACH STATEMENT EXECUTE FUNCTION touch_list_on_entry_change()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TRIGGER trg_touch_list_on_entry_insert ON list_entries`.execute(db);
  await sql`DROP TRIGGER trg_touch_list_on_entry_update ON list_entries`.execute(db);
  await sql`DROP TRIGGER trg_touch_list_on_entry_delete ON list_entries`.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION touch_list_on_entry_change() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
        BEGIN
          UPDATE lists SET updated_at = now()
          WHERE id = COALESCE(NEW.list_id, OLD.list_id);
          RETURN NULL;
        END;
        $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_touch_list_on_entry_change
      AFTER INSERT OR DELETE OR UPDATE ON list_entries
      FOR EACH ROW EXECUTE FUNCTION touch_list_on_entry_change()
  `.execute(db);
}

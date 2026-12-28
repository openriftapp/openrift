import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE users ADD COLUMN is_store boolean NOT NULL DEFAULT false`.execute(db);
  await sql`
    CREATE TABLE store_accounts (
      store_id uuid NOT NULL,
      user_id text NOT NULL,
      stock_collection_id uuid NOT NULL,
      sell_list_id uuid NOT NULL,
      buy_card_list_id uuid NOT NULL,
      buy_printing_list_id uuid NOT NULL,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_store_accounts PRIMARY KEY (store_id),
      CONSTRAINT uq_store_accounts_user UNIQUE (user_id),
      CONSTRAINT uq_store_accounts_stock_collection UNIQUE (stock_collection_id),
      CONSTRAINT uq_store_accounts_sell_list UNIQUE (sell_list_id),
      CONSTRAINT uq_store_accounts_buy_card_list UNIQUE (buy_card_list_id),
      CONSTRAINT uq_store_accounts_buy_printing_list UNIQUE (buy_printing_list_id),
      CONSTRAINT fk_store_accounts_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_accounts_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_accounts_stock_collection_id FOREIGN KEY (stock_collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_accounts_sell_list_id FOREIGN KEY (sell_list_id) REFERENCES lists(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_accounts_buy_card_list_id FOREIGN KEY (buy_card_list_id) REFERENCES lists(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_accounts_buy_printing_list_id FOREIGN KEY (buy_printing_list_id) REFERENCES lists(id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`
    CREATE FUNCTION delete_store_account_user() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        DELETE FROM users WHERE id = OLD.user_id AND is_store;
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_store_accounts_delete_user
      AFTER DELETE ON store_accounts
      FOR EACH ROW EXECUTE FUNCTION delete_store_account_user()
  `.execute(db);
  await sql`
    CREATE FUNCTION delete_store_account_on_owner_change() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        DELETE FROM store_accounts WHERE store_id = NEW.id;
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_stores_owner_change_deletes_account
      AFTER UPDATE OF org_id ON stores
      FOR EACH ROW WHEN (OLD.org_id IS DISTINCT FROM NEW.org_id)
      EXECUTE FUNCTION delete_store_account_on_owner_change()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TRIGGER trg_stores_owner_change_deletes_account ON stores`.execute(db);
  await sql`DELETE FROM users WHERE is_store`.execute(db);
  await sql`DROP TABLE store_accounts`.execute(db);
  await sql`DROP FUNCTION delete_store_account_on_owner_change()`.execute(db);
  await sql`DROP FUNCTION delete_store_account_user()`.execute(db);
  await sql`ALTER TABLE users DROP COLUMN is_store`.execute(db);
}

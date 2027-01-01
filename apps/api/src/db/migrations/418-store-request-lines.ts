import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE card_trades
      ADD COLUMN store_condition text,
      ADD COLUMN store_price_cents integer
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION apply_group_store_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      DECLARE
        successor text;
        doomed uuid[];
      BEGIN
        IF NEW.store_id IS NOT NULL THEN
          -- Waits for a change of the store's people that is under way, as the release below does.
          PERFORM 1 FROM organizations o JOIN stores s ON s.org_id = o.id
            WHERE s.id = NEW.store_id FOR NO KEY UPDATE OF o;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'store % has no owner and cannot run a group', NEW.store_id;
          END IF;
          UPDATE friend_group_members SET role = 'admin'
           WHERE group_id = NEW.id AND role = 'owner' AND NOT is_store_staff;
          PERFORM sync_store_group_staff(NEW.id);
          RETURN NULL;
        END IF;

        PERFORM 1 FROM organizations o JOIN stores s ON s.org_id = o.id
          WHERE s.id = OLD.store_id FOR NO KEY UPDATE OF o;
        -- Locks the trades first: an accept under way finishes before its pins are looked for.
        PERFORM 1 FROM card_trades t JOIN store_accounts a ON a.store_id = OLD.store_id
          WHERE t.group_id = NEW.id AND a.user_id IN (t.giver_user_id, t.receiver_user_id)
          FOR UPDATE OF t;
        SELECT array_agg(t.id) INTO doomed
          FROM card_trades t JOIN store_accounts a ON a.store_id = OLD.store_id
         WHERE t.group_id = NEW.id AND a.user_id IN (t.giver_user_id, t.receiver_user_id)
           AND t.status IN ('pending', 'reserved')
           AND t.giver_sync_applied_at IS NULL AND t.receiver_sync_applied_at IS NULL;
        DELETE FROM card_trade_copies WHERE trade_id = ANY (doomed);
        UPDATE card_trades
           SET status = 'cancelled', closed_at = now(), expires_at = NULL, last_actor_user_id = NULL
         WHERE id = ANY (doomed);
        SELECT user_id INTO successor
          FROM friend_group_members
         WHERE group_id = NEW.id
         ORDER BY (role <> 'member') DESC, joined_at, user_id
         LIMIT 1;
        IF successor IS NULL THEN
          DELETE FROM friend_groups WHERE id = NEW.id;
          RETURN NULL;
        END IF;
        UPDATE friend_group_members
           SET role = CASE WHEN user_id = successor THEN 'owner' WHEN role = 'owner' THEN 'admin' ELSE role END,
             role_without_store = NULL,
               is_store_staff = false
         WHERE group_id = NEW.id AND (is_store_staff OR user_id = successor);
        UPDATE friend_groups SET is_open = false WHERE id = NEW.id AND is_open;
        RETURN NULL;
      END;
      $$
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION apply_group_store_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      DECLARE
        successor text;
      BEGIN
        IF NEW.store_id IS NOT NULL THEN
          -- Waits for a change of the store's people that is under way, as the release below does.
          PERFORM 1 FROM organizations o JOIN stores s ON s.org_id = o.id
            WHERE s.id = NEW.store_id FOR NO KEY UPDATE OF o;
          IF NOT FOUND THEN
            RAISE EXCEPTION 'store % has no owner and cannot run a group', NEW.store_id;
          END IF;
          UPDATE friend_group_members SET role = 'admin'
           WHERE group_id = NEW.id AND role = 'owner' AND NOT is_store_staff;
          PERFORM sync_store_group_staff(NEW.id);
          RETURN NULL;
        END IF;

        PERFORM 1 FROM organizations o JOIN stores s ON s.org_id = o.id
          WHERE s.id = OLD.store_id FOR NO KEY UPDATE OF o;
        DELETE FROM card_trade_copies WHERE trade_id IN (
          SELECT t.id FROM card_trades t JOIN store_accounts a ON a.store_id = OLD.store_id
           WHERE t.group_id = NEW.id AND t.status IN ('pending', 'reserved')
             AND a.user_id IN (t.giver_user_id, t.receiver_user_id)
        );
        UPDATE card_trades t
           SET status = 'cancelled', closed_at = now(), expires_at = NULL, last_actor_user_id = NULL
          FROM store_accounts a
         WHERE a.store_id = OLD.store_id AND t.group_id = NEW.id
           AND t.status IN ('pending', 'reserved')
           AND a.user_id IN (t.giver_user_id, t.receiver_user_id);
        SELECT user_id INTO successor
          FROM friend_group_members
         WHERE group_id = NEW.id
         ORDER BY (role <> 'member') DESC, joined_at, user_id
         LIMIT 1;
        IF successor IS NULL THEN
          DELETE FROM friend_groups WHERE id = NEW.id;
          RETURN NULL;
        END IF;
        UPDATE friend_group_members
           SET role = CASE WHEN user_id = successor THEN 'owner' WHEN role = 'owner' THEN 'admin' ELSE role END,
             role_without_store = NULL,
               is_store_staff = false
         WHERE group_id = NEW.id AND (is_store_staff OR user_id = successor);
        UPDATE friend_groups SET is_open = false WHERE id = NEW.id AND is_open;
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    ALTER TABLE card_trades DROP COLUMN store_condition, DROP COLUMN store_price_cents
  `.execute(db);
}

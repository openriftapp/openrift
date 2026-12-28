import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE friend_groups
      ADD COLUMN store_id uuid,
      ADD COLUMN is_open boolean NOT NULL DEFAULT false,
      ADD CONSTRAINT fk_friend_groups_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
  `.execute(db);
  await sql`
    CREATE INDEX idx_friend_groups_store ON friend_groups (store_id) WHERE store_id IS NOT NULL
  `.execute(db);
  await sql`
    ALTER TABLE friend_group_members 
      ADD COLUMN is_store_staff boolean NOT NULL DEFAULT false,
      ADD COLUMN role_without_store text,
      ADD CONSTRAINT chk_friend_group_members_role_without_store
        CHECK (role_without_store = ANY (ARRAY['admin'::text, 'member'::text])),
      ADD CONSTRAINT chk_friend_group_members_store_staff
        CHECK (is_store_staff = (role_without_store IS NOT NULL))
  `.execute(db);
  await sql`
    DROP INDEX uq_friend_group_one_owner
  `.execute(db);
  await sql`
    CREATE UNIQUE INDEX uq_friend_group_one_owner ON friend_group_members (group_id)
      WHERE role = 'owner' AND NOT is_store_staff
  `.execute(db);
  await sql`
    CREATE TABLE friend_group_store_offers (
      group_id uuid NOT NULL,
      store_id uuid NOT NULL,
      offered_by_user_id text NOT NULL,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_friend_group_store_offers PRIMARY KEY (group_id),
      CONSTRAINT fk_friend_group_store_offers_group_id FOREIGN KEY (group_id) REFERENCES friend_groups(id) ON DELETE CASCADE,
      CONSTRAINT fk_friend_group_store_offers_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_friend_group_store_offers_offered_by_user_id FOREIGN KEY (offered_by_user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`
    CREATE INDEX idx_friend_group_store_offers_store ON friend_group_store_offers (store_id)
  `.execute(db);
  await sql`
    CREATE INDEX idx_friend_group_store_offers_offered_by ON friend_group_store_offers (offered_by_user_id)
  `.execute(db);
  await sql`
    DROP TABLE store_groups
  `.execute(db);
  await sql`
    CREATE FUNCTION sync_store_group_staff(target_group uuid) RETURNS void
      LANGUAGE plpgsql
      AS $$
      DECLARE
        org uuid;
      BEGIN
        SELECT s.org_id INTO org
          FROM friend_groups g JOIN stores s ON s.id = g.store_id
         WHERE g.id = target_group;
        IF org IS NULL THEN
          RETURN;
        END IF;

        UPDATE friend_group_members m
           SET role = role_without_store, is_store_staff = false, role_without_store = NULL
         WHERE m.group_id = target_group AND m.is_store_staff
           AND NOT EXISTS (
             SELECT 1 FROM organization_members om
              WHERE om.org_id = org AND om.user_id = m.user_id AND om.role IN ('owner', 'manager')
           );

        INSERT INTO friend_group_members (group_id, user_id, role, is_store_staff, role_without_store)
        SELECT target_group, om.user_id, CASE om.role WHEN 'owner' THEN 'owner' ELSE 'admin' END, true, 'member'
          FROM organization_members om
         WHERE om.org_id = org AND om.role IN ('owner', 'manager')
        ON CONFLICT (group_id, user_id) DO UPDATE
           SET role = EXCLUDED.role, is_store_staff = true,
             role_without_store = COALESCE(friend_group_members.role_without_store, friend_group_members.role);

        DELETE FROM friend_group_invites i
         USING friend_group_members m
         WHERE i.group_id = target_group AND m.group_id = i.group_id AND m.user_id = i.user_id;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE FUNCTION apply_group_store_change() RETURNS trigger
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
    CREATE TRIGGER trg_friend_groups_store_change
      AFTER UPDATE OF store_id ON friend_groups
      FOR EACH ROW WHEN (OLD.store_id IS DISTINCT FROM NEW.store_id)
      EXECUTE FUNCTION apply_group_store_change()
  `.execute(db);
  await sql`
    CREATE FUNCTION sync_store_groups_of_organization() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      DECLARE
        org uuid := COALESCE(NEW.org_id, OLD.org_id);
      BEGIN
        -- While an organization is being deleted, its stores let go of their groups instead.
        PERFORM 1 FROM organizations WHERE id = org FOR NO KEY UPDATE;
        IF FOUND THEN
          PERFORM sync_store_group_staff(g.id)
             FROM friend_groups g JOIN stores s ON s.id = g.store_id
            WHERE s.org_id = org;
        END IF;
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_organization_members_sync_groups
      AFTER INSERT OR DELETE OR UPDATE OF role ON organization_members
      FOR EACH ROW EXECUTE FUNCTION sync_store_groups_of_organization()
  `.execute(db);
  await sql`
    CREATE FUNCTION release_store_groups() RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        PERFORM 1 FROM organizations WHERE id = OLD.org_id FOR NO KEY UPDATE;
        DELETE FROM friend_group_store_offers WHERE store_id = NEW.id;
        UPDATE friend_groups SET store_id = NULL WHERE store_id = NEW.id;
        RETURN NULL;
      END;
      $$
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_stores_owner_change_releases_groups
      AFTER UPDATE OF org_id ON stores
      FOR EACH ROW WHEN (OLD.org_id IS DISTINCT FROM NEW.org_id)
      EXECUTE FUNCTION release_store_groups()
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION rebalance_friend_group_owner() RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        DECLARE
          successor RECORD;
        BEGIN
          IF OLD.role <> 'owner' THEN
            RETURN OLD;
          END IF;

          -- A store's group is owned by the store, so nobody inherits it.
          IF OLD.is_store_staff THEN
            RETURN OLD;
          END IF;

          SELECT user_id INTO successor
          FROM friend_group_members
          WHERE group_id = OLD.group_id
          ORDER BY (role = 'admin') DESC, joined_at ASC
          LIMIT 1;

          IF FOUND THEN
            UPDATE friend_group_members
               SET role = 'owner'
             WHERE group_id = OLD.group_id AND user_id = successor.user_id;
          ELSE
            DELETE FROM friend_groups WHERE id = OLD.group_id;
          END IF;

          RETURN OLD;
        END;
        $$
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE friend_groups SET store_id = NULL WHERE store_id IS NOT NULL
  `.execute(db);
  await sql`
    DROP TRIGGER trg_stores_owner_change_releases_groups ON stores
  `.execute(db);
  await sql`
    DROP TRIGGER trg_organization_members_sync_groups ON organization_members
  `.execute(db);
  await sql`
    DROP TRIGGER trg_friend_groups_store_change ON friend_groups
  `.execute(db);
  await sql`
    DROP FUNCTION release_store_groups()
  `.execute(db);
  await sql`
    DROP FUNCTION sync_store_groups_of_organization()
  `.execute(db);
  await sql`
    DROP FUNCTION apply_group_store_change()
  `.execute(db);
  await sql`
    DROP FUNCTION sync_store_group_staff(uuid)
  `.execute(db);
  await sql`
    CREATE OR REPLACE FUNCTION rebalance_friend_group_owner() RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        DECLARE
          successor RECORD;
        BEGIN
          IF OLD.role <> 'owner' THEN
            RETURN OLD;
          END IF;

          SELECT user_id INTO successor
          FROM friend_group_members
          WHERE group_id = OLD.group_id
          ORDER BY (role = 'admin') DESC, joined_at ASC
          LIMIT 1;

          IF FOUND THEN
            UPDATE friend_group_members
               SET role = 'owner'
             WHERE group_id = OLD.group_id AND user_id = successor.user_id;
          ELSE
            DELETE FROM friend_groups WHERE id = OLD.group_id;
          END IF;

          RETURN OLD;
        END;
        $$
  `.execute(db);
  await sql`
    DROP TABLE friend_group_store_offers
  `.execute(db);
  await sql`
    DROP INDEX uq_friend_group_one_owner
  `.execute(db);
  await sql`
    CREATE UNIQUE INDEX uq_friend_group_one_owner ON friend_group_members (group_id) WHERE role = 'owner'
  `.execute(db);
  await sql`
    ALTER TABLE friend_group_members DROP COLUMN is_store_staff, DROP COLUMN role_without_store
  `.execute(db);
  await sql`
    ALTER TABLE friend_groups DROP COLUMN store_id, DROP COLUMN is_open
  `.execute(db);
  await sql`
    CREATE TABLE store_groups (
          store_id uuid NOT NULL,
          group_id uuid NOT NULL,
          is_confirmed boolean DEFAULT false NOT NULL,
          created_at timestamp with time zone DEFAULT now() NOT NULL,
          CONSTRAINT pk_store_groups PRIMARY KEY (store_id, group_id),
          CONSTRAINT fk_store_groups_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
          CONSTRAINT fk_store_groups_group_id FOREIGN KEY (group_id) REFERENCES friend_groups(id) ON DELETE CASCADE
        )
  `.execute(db);
  await sql`CREATE INDEX idx_store_groups_group ON store_groups USING btree (group_id)`.execute(db);
}

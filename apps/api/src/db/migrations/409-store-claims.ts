import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE stores ADD COLUMN org_id uuid,
      ADD CONSTRAINT fk_stores_org_id FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL
  `.execute(db);
  await sql`CREATE INDEX idx_stores_org ON stores USING btree (org_id) WHERE org_id IS NOT NULL`.execute(
    db,
  );
  await sql`CREATE INDEX idx_stores_name_trgm ON stores USING gin (name gin_trgm_ops)`.execute(db);
  await sql`
    CREATE TABLE store_profiles (
      store_id uuid NOT NULL,
      description text,
      website text,
      logo_url text,
      opening_hours jsonb,
      hours_note text,
      links jsonb DEFAULT '[]'::jsonb NOT NULL,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      updated_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_store_profiles PRIMARY KEY (store_id),
      CONSTRAINT fk_store_profiles_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT chk_store_profiles_description CHECK (description IS NULL OR length(description) <= 1000),
      CONSTRAINT chk_store_profiles_hours_note CHECK (hours_note IS NULL OR length(hours_note) <= 200),
      CONSTRAINT chk_store_profiles_logo_url CHECK (logo_url IS NULL OR logo_url ~ '^/media/store-logos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]webp$'),
      CONSTRAINT chk_store_profiles_opening_hours_shape CHECK (opening_hours IS NULL OR jsonb_typeof(opening_hours) = 'array'),
      CONSTRAINT chk_store_profiles_links_shape CHECK (jsonb_typeof(links) = 'array')
    )
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON store_profiles
      FOR EACH ROW EXECUTE FUNCTION set_updated_at()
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
  await sql`
    CREATE TABLE store_claims (
      id uuid DEFAULT uuidv7() NOT NULL,
      user_id text NOT NULL,
      store_id uuid,
      proposed_name text,
      proposed_address text,
      proposed_country text,
      proposed_website text,
      message text NOT NULL,
      status text DEFAULT 'pending' NOT NULL,
      confirmation_token text,
      confirmation_email text,
      confirmation_sent_at timestamp with time zone,
      store_answer text,
      answered_at timestamp with time zone,
      reject_note text,
      resolved_at timestamp with time zone,
      resolved_by_user_id text,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      updated_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_store_claims PRIMARY KEY (id),
      CONSTRAINT uq_store_claims_confirmation_token UNIQUE (confirmation_token),
      CONSTRAINT fk_store_claims_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_claims_store_id FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
      CONSTRAINT fk_store_claims_resolved_by_user_id FOREIGN KEY (resolved_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT chk_store_claims_status CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])),
      CONSTRAINT chk_store_claims_store_answer CHECK (store_answer IS NULL OR store_answer = ANY (ARRAY['confirmed'::text, 'denied'::text])),
      CONSTRAINT chk_store_claims_target CHECK (store_id IS NOT NULL OR proposed_name IS NOT NULL),
      CONSTRAINT chk_store_claims_proposed_name CHECK (proposed_name IS NULL OR (length(proposed_name) >= 1 AND length(proposed_name) <= 200)),
      CONSTRAINT chk_store_claims_message CHECK (length(message) <= 1000)
    )
  `.execute(db);
  await sql`CREATE INDEX idx_store_claims_user ON store_claims USING btree (user_id)`.execute(db);
  await sql`CREATE INDEX idx_store_claims_store ON store_claims USING btree (store_id)`.execute(db);
  await sql`
    CREATE INDEX idx_store_claims_resolved_by ON store_claims USING btree (resolved_by_user_id)
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON store_claims
      FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE store_claims, store_groups, store_profiles`.execute(db);
  await sql`DROP INDEX idx_stores_name_trgm`.execute(db);
  await sql`ALTER TABLE stores DROP COLUMN org_id`.execute(db);
}

import type { Kysely } from "kysely";
import { sql } from "kysely";

const PLATFORM_TABLES = ["uvsgames_stores", "playriftbound_organizers", "playloltcg_shops"];

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE stores (
      id uuid DEFAULT uuidv7() NOT NULL,
      slug text NOT NULL,
      name text NOT NULL,
      address text,
      city text,
      country text,
      latitude double precision,
      longitude double precision,
      website text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT pk_stores PRIMARY KEY (id),
      CONSTRAINT uq_stores_slug UNIQUE (slug),
      CONSTRAINT chk_stores_slug CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
      CONSTRAINT chk_stores_name CHECK (length(name) BETWEEN 1 AND 200),
      CONSTRAINT chk_stores_country CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
      CONSTRAINT chk_stores_latitude CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
      CONSTRAINT chk_stores_longitude CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
    )
  `.execute(db);
  await sql`
    CREATE TRIGGER trg_set_updated_at
      BEFORE UPDATE ON stores
      FOR EACH ROW EXECUTE FUNCTION set_updated_at()
  `.execute(db);

  await sql`
    CREATE TABLE store_slug_redirects (
      slug text NOT NULL,
      store_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT pk_store_slug_redirects PRIMARY KEY (slug),
      CONSTRAINT fk_store_slug_redirects_store_id
        FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`
    CREATE INDEX idx_store_slug_redirects_store ON store_slug_redirects (store_id)
  `.execute(db);

  for (const table of PLATFORM_TABLES) {
    await sql`
      ALTER TABLE ${sql.table(table)}
        ADD COLUMN store_id uuid,
        ADD CONSTRAINT ${sql.ref(`fk_${table}_store_id`)}
          FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE SET NULL
    `.execute(db);
    await sql`
      CREATE INDEX ${sql.ref(`idx_${table}_store`)} ON ${sql.table(table)} (store_id)
    `.execute(db);
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const table of PLATFORM_TABLES) {
    await sql`ALTER TABLE ${sql.table(table)} DROP COLUMN store_id`.execute(db);
  }
  await sql`DROP TABLE store_slug_redirects`.execute(db);
  await sql`DROP TABLE stores`.execute(db);
}

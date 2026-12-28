import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE uvsgames_stores
      ADD COLUMN address text,
      ADD COLUMN city text,
      ADD COLUMN state text,
      ADD COLUMN country text,
      ADD COLUMN latitude double precision,
      ADD COLUMN longitude double precision,
      ADD COLUMN website text,
      ADD COLUMN email text,
      ADD CONSTRAINT chk_uvsgames_stores_country
        CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
      ADD CONSTRAINT chk_uvsgames_stores_latitude
        CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
      ADD CONSTRAINT chk_uvsgames_stores_longitude
        CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
  `.execute(db);

  await sql`
    ALTER TABLE playriftbound_organizers
      ADD COLUMN google_place_id text,
      ADD COLUMN website text,
      ADD COLUMN email text,
      ADD COLUMN phone text,
      ADD COLUMN contact_due_at timestamptz
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE playriftbound_organizers
      DROP COLUMN google_place_id,
      DROP COLUMN website,
      DROP COLUMN email,
      DROP COLUMN phone,
      DROP COLUMN contact_due_at
  `.execute(db);

  await sql`
    ALTER TABLE uvsgames_stores
      DROP COLUMN address,
      DROP COLUMN city,
      DROP COLUMN state,
      DROP COLUMN country,
      DROP COLUMN latitude,
      DROP COLUMN longitude,
      DROP COLUMN website,
      DROP COLUMN email
  `.execute(db);
}

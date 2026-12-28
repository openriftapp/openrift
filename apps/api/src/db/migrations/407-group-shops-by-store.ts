import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  // The daily match gives every record a store; one followed before its first run gets it here.
  await sql`
    INSERT INTO stores (slug, name)
    SELECT 'followed-' || md5(followed.key), followed.name FROM (
      SELECT 'uvsgames:' || s.id AS key, s.name FROM uvsgames_stores s
        WHERE s.store_id IS NULL
          AND EXISTS (SELECT 1 FROM friend_group_uvsgames_shops f WHERE f.uvsgames_store_id = s.id)
      UNION ALL
      SELECT 'playriftbound:' || o.id, o.name FROM playriftbound_organizers o
        WHERE o.store_id IS NULL
          AND EXISTS (SELECT 1 FROM friend_group_playriftbound_shops f WHERE f.organizer_id = o.id)
    ) followed
  `.execute(db);
  await sql`
    UPDATE uvsgames_stores s SET store_id = st.id
      FROM stores st WHERE s.store_id IS NULL AND st.slug = 'followed-' || md5('uvsgames:' || s.id)
  `.execute(db);
  await sql`
    UPDATE playriftbound_organizers o SET store_id = st.id
      FROM stores st
      WHERE o.store_id IS NULL AND st.slug = 'followed-' || md5('playriftbound:' || o.id)
  `.execute(db);

  await sql`
    CREATE TABLE friend_group_shops (
      group_id uuid NOT NULL,
      store_id uuid NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT pk_friend_group_shops PRIMARY KEY (group_id, store_id),
      CONSTRAINT fk_friend_group_shops_group_id
        FOREIGN KEY (group_id) REFERENCES friend_groups (id) ON DELETE CASCADE,
      CONSTRAINT fk_friend_group_shops_store_id
        FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`CREATE INDEX idx_friend_group_shops_store ON friend_group_shops (store_id)`.execute(db);
  await sql`
    INSERT INTO friend_group_shops (group_id, store_id, created_at)
    SELECT group_id, store_id, min(created_at) FROM (
      SELECT f.group_id, s.store_id, f.created_at
        FROM friend_group_uvsgames_shops f JOIN uvsgames_stores s ON s.id = f.uvsgames_store_id
      UNION ALL
      SELECT f.group_id, o.store_id, f.created_at
        FROM friend_group_playriftbound_shops f
        JOIN playriftbound_organizers o ON o.id = f.organizer_id
    ) followed
    GROUP BY group_id, store_id
  `.execute(db);
  await sql`DROP TABLE friend_group_uvsgames_shops`.execute(db);
  await sql`DROP TABLE friend_group_playriftbound_shops`.execute(db);

  await sql`
    CREATE VIEW meta_event_stores AS
      SELECT src.meta_event_id, s.store_id
        FROM meta_event_sources src
        JOIN uvsgames_events e ON e.external_id = src.external_id
        JOIN uvsgames_stores s ON s.id = e.store_id
        WHERE src.provider = 'uvsgames' AND s.store_id IS NOT NULL
      UNION ALL
      SELECT src.meta_event_id, o.store_id
        FROM meta_event_sources src
        JOIN playriftbound_events e ON e.tournament_id = src.external_id
        JOIN playriftbound_organizers o ON o.id = e.organizer_id
        WHERE src.provider = 'playriftbound' AND o.store_id IS NOT NULL
      UNION ALL
      SELECT src.meta_event_id, p.store_id
        FROM meta_event_sources src
        JOIN playloltcg_events e
          ON e.activity_shop_id =
            CASE WHEN src.provider = 'playloltcg' THEN src.external_id::integer END
        JOIN playloltcg_shops p ON p.id = e.shop_id
        WHERE src.provider = 'playloltcg' AND p.store_id IS NOT NULL
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP VIEW meta_event_stores`.execute(db);

  await sql`
    CREATE TABLE friend_group_uvsgames_shops (
      group_id uuid NOT NULL,
      uvsgames_store_id integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT pk_friend_group_uvsgames_shops PRIMARY KEY (group_id, uvsgames_store_id),
      CONSTRAINT fk_friend_group_uvsgames_shops_group_id
        FOREIGN KEY (group_id) REFERENCES friend_groups (id) ON DELETE CASCADE,
      CONSTRAINT fk_friend_group_uvsgames_shops_uvsgames_store_id
        FOREIGN KEY (uvsgames_store_id) REFERENCES uvsgames_stores (id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`
    CREATE INDEX idx_friend_group_uvsgames_shops_store
      ON friend_group_uvsgames_shops (uvsgames_store_id)
  `.execute(db);
  await sql`
    CREATE TABLE friend_group_playriftbound_shops (
      group_id uuid NOT NULL,
      organizer_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT pk_friend_group_playriftbound_shops PRIMARY KEY (group_id, organizer_id),
      CONSTRAINT fk_friend_group_playriftbound_shops_group_id
        FOREIGN KEY (group_id) REFERENCES friend_groups (id) ON DELETE CASCADE,
      CONSTRAINT fk_friend_group_playriftbound_shops_organizer_id
        FOREIGN KEY (organizer_id) REFERENCES playriftbound_organizers (id) ON DELETE CASCADE
    )
  `.execute(db);
  await sql`
    CREATE INDEX idx_friend_group_playriftbound_shops_organizer
      ON friend_group_playriftbound_shops (organizer_id)
  `.execute(db);
  await sql`
    INSERT INTO friend_group_uvsgames_shops (group_id, uvsgames_store_id, created_at)
    SELECT f.group_id, s.id, f.created_at
      FROM friend_group_shops f JOIN uvsgames_stores s ON s.store_id = f.store_id
  `.execute(db);
  await sql`
    INSERT INTO friend_group_playriftbound_shops (group_id, organizer_id, created_at)
    SELECT f.group_id, o.id, f.created_at
      FROM friend_group_shops f JOIN playriftbound_organizers o ON o.store_id = f.store_id
  `.execute(db);
  await sql`DROP TABLE friend_group_shops`.execute(db);
}

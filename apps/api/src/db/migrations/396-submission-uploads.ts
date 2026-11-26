import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE submission_uploads (
      url text NOT NULL,
      user_id text NOT NULL,
      width integer NOT NULL,
      height integer NOT NULL,
      bytes integer NOT NULL,
      quad jsonb,
      rotation smallint DEFAULT 0 NOT NULL,
      created_at timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT pk_submission_uploads PRIMARY KEY (url),
      CONSTRAINT fk_submission_uploads_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT chk_submission_uploads_url CHECK (url LIKE '/media/submissions/%'),
      CONSTRAINT chk_submission_uploads_size CHECK (width > 0 AND height > 0 AND bytes > 0),
      CONSTRAINT chk_submission_uploads_quad_shape CHECK (quad IS NULL OR jsonb_typeof(quad) = 'array'),
      CONSTRAINT chk_submission_uploads_rotation CHECK (rotation = ANY (ARRAY[0, 90, 180, 270]))
    )
  `.execute(db);
  await sql`CREATE INDEX idx_submission_uploads_user_id_created_at ON submission_uploads (user_id, created_at)`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TABLE submission_uploads`.execute(db);
}

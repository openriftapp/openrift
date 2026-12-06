import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE candidate_printings
      ADD COLUMN face_id uuid,
      ADD COLUMN pair_id uuid,
      ADD CONSTRAINT fk_candidate_printings_face_id FOREIGN KEY (face_id) REFERENCES faces(id) ON DELETE SET NULL
  `.execute(db);
  await sql`CREATE INDEX idx_candidate_printings_pair_id ON candidate_printings (pair_id) WHERE pair_id IS NOT NULL`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE candidate_printings DROP COLUMN face_id, DROP COLUMN pair_id`.execute(db);
}

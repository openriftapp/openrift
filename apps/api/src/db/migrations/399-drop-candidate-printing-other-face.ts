import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE candidate_printings DROP COLUMN other_face_id`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE candidate_printings
      ADD COLUMN other_face_id uuid,
      ADD CONSTRAINT fk_candidate_printings_other_face_id FOREIGN KEY (other_face_id) REFERENCES faces(id) ON DELETE SET NULL
  `.execute(db);
  await sql`CREATE INDEX idx_candidate_printings_other_face_id ON candidate_printings (other_face_id) WHERE other_face_id IS NOT NULL`.execute(
    db,
  );
}

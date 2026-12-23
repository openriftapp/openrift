import type { Kysely } from "kysely";
import { sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE tag_categories
      SET slug = 'champion', label = CASE label WHEN 'Legend' THEN 'Champion' ELSE label END
      WHERE slug = 'legend';
    UPDATE tag_categories
      SET slug = 'trait', label = CASE label WHEN 'Species' THEN 'Trait' ELSE label END
      WHERE slug = 'species';
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE tag_categories SET slug = 'legend', label = 'Legend' WHERE slug = 'champion';
    UPDATE tag_categories SET slug = 'species', label = 'Species' WHERE slug = 'trait';
  `.execute(db);
}

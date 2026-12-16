import type { KeepPriorityOrders } from "@openrift/shared/list-rule-eval";
import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { MarkersTable } from "../../../db/tables/catalog.js";
import type { DomainsTable, RaritiesTable, ReferenceTable } from "../../../db/tables/reference.js";

type EnumRow = Selectable<ReferenceTable>;
type DomainRow = Selectable<DomainsTable>;
type RarityRow = Selectable<RaritiesTable>;
type MarkerRow = Selectable<MarkersTable>;

/** A `languages` row remapped onto the standard slug/label enum shape. */
interface LanguageEnumRow {
  slug: string;
  label: string;
  color: string | null;
  sortOrder: number;
  isWellKnown: boolean;
}

export interface AllEnumRows {
  cardTypes: EnumRow[];
  rarities: RarityRow[];
  domains: DomainRow[];
  superTypes: EnumRow[];
  finishes: EnumRow[];
  artVariants: EnumRow[];
  cardSizes: EnumRow[];
  deckFormats: EnumRow[];
  deckZones: EnumRow[];
  conditions: EnumRow[];
  graders: EnumRow[];
  languages: LanguageEnumRow[];
  markers: MarkerRow[];
}

/** Read-only queries for reference tables (enums backed by DB rows). */
export function enumsRepo(db: Kysely<Database>) {
  function list(
    table: keyof Pick<
      Database,
      | "cardTypes"
      | "superTypes"
      | "finishes"
      | "artVariants"
      | "cardSizes"
      | "deckFormats"
      | "deckZones"
      | "conditions"
      | "graders"
    >,
  ): Promise<EnumRow[]> {
    return db.selectFrom(table).selectAll().orderBy("sortOrder").execute();
  }

  return {
    /**
     * A token that changes whenever any reference table's content changes. The catalog
     * `response` version covers the tables with a catalog-version trigger; the rest are hashed.
     */
    async contentVersion(): Promise<string> {
      const digest = (table: string) =>
        sql`coalesce((SELECT md5(string_agg(t::text, ',' ORDER BY t::text)) FROM ${sql.raw(table)} t), '')`;
      const untriggered = ["deck_formats", "deck_zones", "conditions", "graders"];
      const result = await sql<{ token: string }>`SELECT ${sql.join(
        [
          sql`coalesce((SELECT version::text FROM catalog_versions WHERE scope = 'response'), '')`,
          ...untriggered.map((t) => digest(t)),
        ],
        sql` || '|' || `,
      )} AS token`.execute(db);
      return result.rows[0]?.token ?? "";
    },

    /**
     * The reference orders a trade rule needs: finish / rarity / art-variant
     * slugs premium last to rank owned copies, condition slugs best first for
     * `cond>=` in its search.
     */
    async keepPriorityOrders(): Promise<KeepPriorityOrders> {
      const [finishes, rarities, artVariants, conditions] = await Promise.all([
        db.selectFrom("finishes").select("slug").orderBy("sortOrder").execute(),
        db.selectFrom("rarities").select("slug").orderBy("sortOrder").execute(),
        db.selectFrom("artVariants").select("slug").orderBy("sortOrder").execute(),
        db.selectFrom("conditions").select("slug").orderBy("sortOrder").execute(),
      ]);
      return {
        finishes: finishes.map((row) => row.slug),
        rarities: rarities.map((row) => row.slug),
        artVariants: artVariants.map((row) => row.slug),
        conditions: conditions.map((row) => row.slug),
      };
    },

    deckZones(): Promise<EnumRow[]> {
      return list("deckZones");
    },

    async all(): Promise<AllEnumRows> {
      const [
        cardTypes,
        rarities,
        domains,
        superTypes,
        finishes,
        artVariants,
        cardSizes,
        deckFormats,
        deckZones,
        conditions,
        graders,
        languageRows,
        markers,
      ] = await Promise.all([
        list("cardTypes"),
        db.selectFrom("rarities").selectAll().orderBy("sortOrder").execute(),
        db.selectFrom("domains").selectAll().orderBy("sortOrder").execute(),
        list("superTypes"),
        list("finishes"),
        list("artVariants"),
        list("cardSizes"),
        list("deckFormats"),
        list("deckZones"),
        list("conditions"),
        list("graders"),
        db.selectFrom("languages").selectAll().orderBy("sortOrder").orderBy("name").execute(),
        db.selectFrom("markers").selectAll().orderBy("sortOrder").orderBy("label").execute(),
      ]);

      const languages = languageRows.map((row) => ({
        slug: row.code,
        label: row.name,
        color: row.color,
        sortOrder: row.sortOrder,
        isWellKnown: false,
      }));

      return {
        cardTypes,
        rarities,
        domains,
        superTypes,
        finishes,
        artVariants,
        cardSizes,
        deckFormats,
        deckZones,
        conditions,
        graders,
        languages,
        markers,
      };
    },
  };
}

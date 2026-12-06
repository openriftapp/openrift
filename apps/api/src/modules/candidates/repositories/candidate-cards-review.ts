import type { DismissedValueRow } from "@openrift/shared/contracts/admin/card-mutations";
import type { ExpressionBuilder, Kysely, UpdateResult } from "kysely";
import { sql } from "kysely";

import { translatedCandidateTags } from "../../../db/helpers.js";
import type { Database } from "../../../db/tables.js";
import { liveCardForNorm } from "../../../repositories/candidate-card-sql.js";
import { notHiddenSource, notIgnoredCard, notIgnoredPrinting } from "./candidate-cards-shared.js";

/**
 * The proposed card values, in the shape `candidate_cards` stores them.
 * Optional properties throughout: the insertable column types allow `undefined`
 * for "not provided", which a sparse correction relies on.
 */
export interface ProposedCard {
  name: string;
  types?: string[];
  might?: number | null;
  energy?: number | null;
  power?: number | null;
  mightBonus?: number | null;
  tags?: string[];
  superTypes?: string[];
  domains?: string[];
}

/** The proposed printing values, in the shape `candidate_printings` stores them. */
export interface ProposedPrinting {
  printingId?: string | null;
  paired?: boolean;
  shortCode: string;
  /** Part of the printing's identity, not a compared field. */
  finish?: string | null;
  /** Part of the printing's identity, not a compared field. */
  markerSlugs?: string[];
  rarity?: string | null;
  artist?: string | null;
  artVariant?: string | null;
  size?: string | null;
  isSigned?: boolean | null;
  isOvernumbered?: boolean | null;
  flavorText?: string | null;
  printedRulesText?: string | null;
  printedEffectText?: string | null;
  printedName?: string | null;
  language?: string | null;
  imageUrl?: string | null;
}

export interface SourceReviewGroup {
  provider: string;
  normName: string;
  candidateCardId: string;
  cardName: string;
  uncheckedCards: number;
  uncheckedPrintings: number;
  newPrintings: number;
  createdAt: Date;
}

const uncheckedPrintingsPerCard = sql<number>`(
  select count(*) from candidate_printings cp
  where cp.candidate_card_id = cc.id
    and cp.checked_at is null
    and ${notIgnoredPrinting("cp", "cc")}
)`;

const newPrintingsPerCard = sql<number>`(
  select count(*) from candidate_printings cp
  where cp.candidate_card_id = cc.id
    and cp.printing_id is null
    and ${notIgnoredPrinting("cp", "cc")}
)`;

/** A candidate card the card's detail lists: by name, by a linked printing or by a face's code. */
function candidateCardOfCard(
  eb: ExpressionBuilder<Database, "candidateCards">,
  normNames: readonly string[],
  cardId: string,
) {
  const linkedByPrintingId = eb
    .selectFrom("candidatePrintings")
    .innerJoin("printingSidesOrdered as s", "s.printingId", "candidatePrintings.printingId")
    .select("candidatePrintings.candidateCardId")
    .where("s.cardId", "=", cardId);
  const printingShortCodes = eb
    .selectFrom("faces")
    .select("shortCode")
    .where("cardId", "=", cardId);
  const linkedByShortCode = eb
    .selectFrom("candidatePrintings as ps_match")
    .select("ps_match.candidateCardId")
    .where("ps_match.shortCode", "in", printingShortCodes);
  return eb.or([
    ...(normNames.length > 0 ? [eb("candidateCards.normName", "in", [...normNames])] : []),
    eb("candidateCards.id", "in", linkedByPrintingId),
    eb("candidateCards.id", "in", linkedByShortCode),
  ]);
}

export function candidateReviewRepo(db: Kysely<Database>) {
  return {
    candidateCardById(candidateCardId: string): Promise<
      | {
          id: string;
          provider: string;
          externalId: string;
          name: string;
          normName: string;
        }
      | undefined
    > {
      return db
        .selectFrom("candidateCards")
        .select(["id", "provider", "externalId", "name", "normName"])
        .where("id", "=", candidateCardId)
        .executeTakeFirst();
    },

    async checkCandidatePrintingsForCard(
      candidateCardId: string,
      exceptIds: readonly string[] = [],
    ): Promise<void> {
      let query = db
        .updateTable("candidatePrintings")
        .set({ checkedAt: new Date() })
        .where("candidateCardId", "=", candidateCardId)
        .where("checkedAt", "is", null);
      if (exceptIds.length > 0) {
        query = query.where("id", "not in", [...exceptIds]);
      }
      await query.execute();
    },

    async listSourceReviewGroups(excludeProvider: string): Promise<SourceReviewGroup[]> {
      const rows = await sql<SourceReviewGroup>`
        with card_stats as (
          select
            cc.id, cc.provider, cc.norm_name, cc.name, cc.created_at, cc.checked_at,
            ${uncheckedPrintingsPerCard} as unchecked_printings,
            ${newPrintingsPerCard} as new_printings
          from candidate_cards cc
          where cc.provider <> ${excludeProvider}
            and ${notIgnoredCard("cc")}
            and ${notHiddenSource("cc")}
        ),
        groups as (
          select
            provider,
            norm_name as "normName",
            (array_agg(id order by created_at, id))[1] as "candidateCardId",
            (array_agg(name order by created_at, id))[1] as "cardName",
            count(*) filter (where checked_at is null)::int as "uncheckedCards",
            coalesce(sum(unchecked_printings), 0)::int as "uncheckedPrintings",
            coalesce(sum(new_printings), 0)::int as "newPrintings",
            min(created_at) as "createdAt"
          from card_stats
          group by provider, norm_name
        )
        select * from groups
        where "uncheckedCards" > 0 or "uncheckedPrintings" > 0
      `.execute(db);
      return rows.rows;
    },

    async cardSlugsByNormNames(normNames: string[]): Promise<{ normName: string; slug: string }[]> {
      if (normNames.length === 0) {
        return [];
      }
      const rows = await sql<{ normName: string; slug: string | null }>`
        select
          n.norm_name as "normName",
          (select live_card.slug from (${liveCardForNorm(sql.ref("n.norm_name"))}) live_card) as slug
        from unnest(${normNames}::text[]) as n(norm_name)
      `.execute(db);
      return rows.rows.filter(
        (row): row is { normName: string; slug: string } => row.slug !== null,
      );
    },

    /**
     * How far review has got on each candidate: whether the card itself is
     * checked, and how many of its printings are not. A user submission is only
     * settled once both are done, so checking one printing of a multi-printing
     * submission doesn't resolve it early.
     */
    async reviewStateForCandidates(
      candidateCardIds: string[],
    ): Promise<Map<string, { checked: boolean; uncheckedPrintings: number }>> {
      const states = new Map<string, { checked: boolean; uncheckedPrintings: number }>();
      if (candidateCardIds.length === 0) {
        return states;
      }
      const rows = await db
        .selectFrom("candidateCards as cc")
        .leftJoin("candidatePrintings as cp", (join) =>
          join.onRef("cp.candidateCardId", "=", "cc.id").on("cp.checkedAt", "is", null),
        )
        .select(({ fn }) => [
          "cc.id",
          "cc.checkedAt",
          fn.count<string>("cp.id").as("uncheckedPrintings"),
        ])
        .where("cc.id", "in", candidateCardIds)
        .groupBy(["cc.id", "cc.checkedAt"])
        .execute();
      for (const row of rows) {
        states.set(row.id, {
          checked: row.checkedAt !== null,
          uncheckedPrintings: Number(row.uncheckedPrintings),
        });
      }
      return states;
    },

    // Reads current values from candidate staging, not the ledger, so the review-time comparison stays live.
    async proposalForCandidate(
      candidateCardId: string,
    ): Promise<{ card: ProposedCard; printings: ProposedPrinting[] } | null> {
      const card = await db
        .selectFrom("candidateCards")
        .select([
          "name",
          "types",
          "might",
          "energy",
          "power",
          "mightBonus",
          "superTypes",
          "domains",
        ])
        .select(translatedCandidateTags("candidateCards").as("tags"))
        .where("id", "=", candidateCardId)
        .executeTakeFirst();
      if (!card) {
        return null;
      }
      const printings = await db
        .selectFrom("candidatePrintings")
        .select([
          "printingId",
          sql<boolean>`pair_id is not null`.as("paired"),
          "shortCode",
          // Identity, not compared: a short code alone does not distinguish a
          // card's finishes and languages from one another.
          "finish",
          "markerSlugs",
          "language",
          "rarity",
          "artist",
          "artVariant",
          "size",
          "isSigned",
          "isOvernumbered",
          "flavorText",
          "printedRulesText",
          "printedEffectText",
          "printedName",
          "imageUrl",
        ])
        .where("candidateCardId", "=", candidateCardId)
        .execute();
      return { card, printings };
    },

    async moveCandidateCardToCard(
      candidateCardId: string,
      card: { name: string; normName: string },
    ): Promise<void> {
      await db
        .updateTable("candidateCards")
        .set({
          name: card.name,
          normName: card.normName,
          types: [],
          superTypes: [],
          domains: [],
          might: null,
          energy: null,
          power: null,
          mightBonus: null,
          tags: [],
          rulesText: null,
          effectText: null,
          checkedAt: null,
        })
        .where("id", "=", candidateCardId)
        .execute();
      await db
        .updateTable("candidatePrintings")
        .set({ printingId: null, checkedAt: null })
        .where("candidateCardId", "=", candidateCardId)
        .execute();
    },

    checkCandidateCard(candidateCardId: string): Promise<UpdateResult> {
      return db
        .updateTable("candidateCards")
        .set({ checkedAt: new Date() })
        .where("id", "=", candidateCardId)
        .executeTakeFirst();
    },

    async listDismissedValues(): Promise<DismissedValueRow[]> {
      const result = await sql<DismissedValueRow>`
        select 'printing' as kind, cp.id as "candidateId", cc.provider, cc.name as "cardName",
          cp.short_code as "shortCode", entry.key as field, entry.value
        from candidate_printings cp
        join candidate_cards cc on cc.id = cp.candidate_card_id
        cross join lateral jsonb_each(cp.dismissed_values) entry
        where cp.dismissed_values <> '{}'::jsonb
        union all
        select 'card', cc.id, cc.provider, cc.name, null, entry.key, entry.value
        from candidate_cards cc
        cross join lateral jsonb_each(cc.dismissed_values) entry
        where cc.dismissed_values <> '{}'::jsonb
        order by 4, 5 nulls first, 6
      `.execute(db);
      return result.rows;
    },

    async dismissCandidateValue(
      kind: "card" | "printing",
      candidateId: string,
      field: string,
      value: unknown,
    ): Promise<{ candidateCardId: string } | undefined> {
      if (kind === "card") {
        return await db
          .updateTable("candidateCards")
          .set({
            dismissedValues: sql`dismissed_values || jsonb_build_object(${field}::text, ${value ?? null}::jsonb)`,
          })
          .where("id", "=", candidateId)
          .returning("id as candidateCardId")
          .executeTakeFirst();
      }
      return await db
        .updateTable("candidatePrintings")
        .set({
          dismissedValues: sql`dismissed_values || jsonb_build_object(${field}::text, ${value ?? null}::jsonb)`,
        })
        .where("id", "=", candidateId)
        .returning("candidateCardId")
        .executeTakeFirst();
    },

    async restoreCandidateValue(
      kind: "card" | "printing",
      candidateId: string,
      field: string,
    ): Promise<boolean> {
      const rows = await db
        .updateTable(kind === "card" ? "candidateCards" : "candidatePrintings")
        .set({ dismissedValues: sql`dismissed_values - ${field}::text` })
        .where("id", "=", candidateId)
        .returning("id")
        .execute();
      return rows.length > 0;
    },

    async uncheckCandidateCards(candidateCardIds: readonly string[]): Promise<number> {
      const rows = await db
        .updateTable("candidateCards")
        .set({ checkedAt: null })
        .where("id", "in", [...candidateCardIds])
        .returning("id")
        .execute();
      return rows.length;
    },

    uncheckCandidateCard(candidateCardId: string): Promise<UpdateResult> {
      return db
        .updateTable("candidateCards")
        .set({ checkedAt: null })
        .where("id", "=", candidateCardId)
        .executeTakeFirst();
    },

    /**
     * Checks the candidate cards that belong to the card, or only `onlyIds` among them. The returned
     * ids are every belonging candidate in that set, not only the rows this call flipped.
     */
    async checkAllCandidateCards(
      normNames: string[],
      cardId: string,
      onlyIds?: readonly string[],
    ): Promise<{ updated: number; candidateCardIds: string[] }> {
      const matches = (eb: ExpressionBuilder<Database, "candidateCards">) =>
        onlyIds === undefined
          ? candidateCardOfCard(eb, normNames, cardId)
          : eb.and([
              eb("candidateCards.id", "in", [...onlyIds]),
              candidateCardOfCard(eb, normNames, cardId),
            ]);
      if (onlyIds?.length === 0) {
        return { updated: 0, candidateCardIds: [] };
      }

      const rows = await db
        .updateTable("candidateCards")
        .set({ checkedAt: new Date() })
        .where(matches)
        .where("checkedAt", "is", null)
        .returning("id")
        .execute();

      const allMatching = await db
        .selectFrom("candidateCards")
        .select("id")
        .where(matches)
        .execute();

      return { updated: rows.length, candidateCardIds: allMatching.map((row) => row.id) };
    },

    async checkCandidatePrintingsOfCard(
      normNames: string[],
      cardId: string,
      ids: readonly string[],
    ): Promise<{ updated: number; matchedIds: string[]; candidateCardIds: string[] }> {
      if (ids.length === 0) {
        return { updated: 0, matchedIds: [], candidateCardIds: [] };
      }
      const ofCard = db
        .selectFrom("candidateCards")
        .select("candidateCards.id")
        .where((eb) => candidateCardOfCard(eb, normNames, cardId));
      const rows = await db
        .updateTable("candidatePrintings")
        .set({ checkedAt: new Date() })
        .where("id", "in", [...ids])
        .where("candidateCardId", "in", ofCard)
        .where("checkedAt", "is", null)
        .returning("id")
        .execute();
      const matched = await db
        .selectFrom("candidatePrintings")
        .select(["id", "candidateCardId"])
        .where("id", "in", [...ids])
        .where("candidateCardId", "in", ofCard)
        .execute();
      return {
        updated: rows.length,
        matchedIds: matched.map((row) => row.id),
        candidateCardIds: [...new Set(matched.map((row) => row.candidateCardId))],
      };
    },

    checkCandidatePrinting(id: string): Promise<{ candidateCardId: string } | undefined> {
      return db
        .updateTable("candidatePrintings")
        .set({ checkedAt: new Date() })
        .where("id", "=", id)
        .returning("candidateCardId")
        .executeTakeFirst();
    },

    async uncheckCandidatePrintings(ids: readonly string[]): Promise<number> {
      const rows = await db
        .updateTable("candidatePrintings")
        .set({ checkedAt: null })
        .where("id", "in", [...ids])
        .returning("id")
        .execute();
      return rows.length;
    },

    uncheckCandidatePrinting(id: string): Promise<UpdateResult> {
      return db
        .updateTable("candidatePrintings")
        .set({ checkedAt: null })
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async checkAllCandidatePrintings(
      printingId?: string,
      extraIds?: string[],
    ): Promise<{ updated: number; ids: string[]; candidateCardIds: string[] }> {
      if (!printingId && !extraIds?.length) {
        return { updated: 0, ids: [], candidateCardIds: [] };
      }
      const rows = await db
        .updateTable("candidatePrintings")
        .set({ checkedAt: new Date() })
        .where((eb) =>
          eb.or([
            ...(printingId ? [eb("printingId", "=", printingId)] : []),
            ...(extraIds?.length ? [eb("id", "in", extraIds)] : []),
          ]),
        )
        .where("checkedAt", "is", null)
        .returning(["id", "candidateCardId"])
        .execute();
      return {
        updated: rows.length,
        ids: rows.map((row) => row.id),
        candidateCardIds: [...new Set(rows.map((row) => row.candidateCardId))],
      };
    },

    async checkByProvider(
      provider: string,
      now: Date,
    ): Promise<{ cardsChecked: number; printingsChecked: number }> {
      const cardResult = await db
        .updateTable("candidateCards")
        .set({ checkedAt: now })
        .where("provider", "=", provider)
        .where("checkedAt", "is", null)
        .executeTakeFirstOrThrow();

      const printingResult = await db
        .updateTable("candidatePrintings")
        .set({ checkedAt: now })
        .where("checkedAt", "is", null)
        .where(
          "candidateCardId",
          "in",
          db.selectFrom("candidateCards").select("id").where("provider", "=", provider),
        )
        .executeTakeFirstOrThrow();

      return {
        cardsChecked: Number(cardResult.numUpdatedRows),
        printingsChecked: Number(printingResult.numUpdatedRows),
      };
    },
  };
}

import type {
  CardSubmissionKind,
  CardSubmissionReason,
  CardSubmissionStatus,
  MissingImagePrinting,
} from "@openrift/shared/contracts/card-submissions";
import type { Expression, ExpressionBuilder, Kysely, Selectable, SqlBool } from "kysely";
import { expressionBuilder, sql } from "kysely";
import { jsonArrayFrom, jsonObjectFrom } from "kysely/helpers/postgres";

import { primaryCardTypeSql } from "../../../db/helpers.js";
import type { Database } from "../../../db/tables.js";
import type { CardSubmissionsTable } from "../../../db/tables/candidates.js";
import { buildPrintingLinkKey, buildSizedPrintingLinkKey } from "../../../lib/printing-link-key.js";
import { liveCardForNorm } from "../../../repositories/candidate-card-sql.js";
import {
  hasActiveFaceImage,
  joinPublicFaceImage,
  keysetCursorPredicate,
} from "../../../repositories/query-helpers.js";
import { notHiddenSource, notIgnoredCard, notIgnoredPrinting } from "./candidate-cards-shared.js";

const submittedCardColumns = [
  "candidateCards.name",
  "candidateCards.types",
  "candidateCards.superTypes",
  "candidateCards.domains",
  "candidateCards.energy",
  "candidateCards.power",
  "candidateCards.might",
  "candidateCards.mightBonus",
  "candidateCards.tags",
] as const;

const submittedPrintingFields = [
  "id",
  "shortCode",
  "publicCode",
  "setId",
  "setName",
  "rarity",
  "finish",
  "size",
  "language",
  "artVariant",
  "printedName",
  "printedYear",
  "artist",
  "isSigned",
  "isOvernumbered",
  "printedRulesText",
  "printedEffectText",
  "flavorText",
  "markerSlugs",
  "distributionChannelSlugs",
  "imageUrl",
] as const;

const submittedPrintingColumns = submittedPrintingFields.map(
  (field) => `candidatePrintings.${field}` as const,
);
const otherSideColumns = submittedPrintingFields.map((field) => `otherSide.${field}` as const);

export type CardSubmissionRow = Selectable<CardSubmissionsTable>;

function ofSubmission(
  eb: ExpressionBuilder<Database, "candidatePrintings">,
  candidateCardId: string,
): Expression<SqlBool> {
  // Never NULL, so a caller can negate it: `pair_id IN (...)` is NULL on an unpaired row.
  return eb.or([
    eb("candidatePrintings.candidateCardId", "=", candidateCardId),
    eb.and([
      eb("candidatePrintings.pairId", "is not", null),
      eb(
        "candidatePrintings.pairId",
        "in",
        eb
          .selectFrom("candidatePrintings as own")
          .select("own.pairId")
          .where("own.candidateCardId", "=", candidateCardId)
          .where("own.pairId", "is not", null),
      ),
    ]),
  ]);
}

export interface PendingReviewQueueRow {
  id: string;
  kind: CardSubmissionKind;
  provider: string;
  cardName: string;
  normName: string;
  candidateCardId: string;
  submitterName: string | null;
  note: string | null;
  proposedDiff: string[];
  uncheckedPrintings: number;
  newPrintings: number;
  createdAt: Date;
}

interface LiveCardSnapshot {
  name: string;
  type: string;
  might: number | null;
  energy: number | null;
  power: number | null;
  mightBonus: number | null;
  tags: string[];
  superTypes: string[];
  domains: string[];
}

export interface LivePrintingSnapshot {
  key: string;
  shortCode: string;
  finish: string;
  markerSlugs: string[];
  rarity: string | null;
  artist: string | null;
  artVariant: string | null;
  size: string | null;
  isSigned: boolean;
  isOvernumbered: boolean;
  flavorText: string | null;
  printedRulesText: string | null;
  printedEffectText: string | null;
  printedName: string | null;
  language: string | null;
  hasImage: boolean;
}

/** The live side of the comparison; `card` is null for a new-card submission. */
export interface LiveSnapshot {
  card: LiveCardSnapshot | null;
  /**
   * Keyed by {@link buildSizedPrintingLinkKey}, **not** by short code. One short code
   * covers every finish and language of a printing (a card with 4 languages ×
   * 2 finishes has 8 rows all reading `OGN-002`), so a short-code map collapses
   * them onto whichever row was written last and every proposed printing then
   * compares against an arbitrary sibling. Size is in the key: a standard and an
   * oversized printing share every other identity field.
   */
  printings: Map<string, LivePrintingSnapshot>;
  printingsById: Map<string, LivePrintingSnapshot[]>;
}

/** An admin decision on any side ends the contributor's chance to withdraw. */
function untouchedSubmission() {
  const eb = expressionBuilder<Database, never>();
  return sql<boolean>`(
    card_submissions.accepted_card_id is null and card_submissions.resolved_by_user_id is null
    and candidate_cards.checked_at is null and candidate_cards.dismissed_values = '{}'::jsonb
    and ${notIgnoredCard("candidate_cards")}
    and not exists (
      select 1 from candidate_printings as side
      join candidate_cards as owner_card on owner_card.id = side.candidate_card_id
      where (side.candidate_card_id = candidate_cards.id or side.pair_id in (
        select own_side.pair_id from candidate_printings as own_side
        where own_side.candidate_card_id = candidate_cards.id
      ))
      and (side.checked_at is not null or side.dismissed_values <> '{}'::jsonb
        or owner_card.checked_at is not null or owner_card.dismissed_values <> '{}'::jsonb
        or ${eb.not(notIgnoredCard("owner_card"))}
        or ${eb.not(notIgnoredPrinting("side", "owner_card"))})
    )
  )`;
}

/**
 * The durable outcome record for in-app card submissions. Separate from
 * `candidate_cards` because staging is disposable and a contributor's history
 * is not.
 */
export function cardSubmissionsRepo(db: Kysely<Database>) {
  return {
    /**
     * Called inside the ingest transaction so a candidate row never exists
     * without its ledger row.
     */
    async insert(values: {
      userId: string;
      provider: string;
      externalId: string;
      candidateCardId: string;
      kind: CardSubmissionKind;
      cardName: string;
      cardSlug: string | null;
      note: string | null;
      proposedDiff: string[];
    }): Promise<string> {
      const row = await db
        .insertInto("cardSubmissions")
        .values(values)
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    // Returns up to `limit + 1` rows so the caller can detect a next page.
    listByUser(
      userId: string,
      options: { cursor?: string | null; limit: number },
    ): Promise<CardSubmissionRow[]> {
      return db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("userId", "=", userId)
        .where("withdrawnAt", "is", null)
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(options.limit + 1)
        .$if(Boolean(options.cursor), (query) =>
          query.where(
            keysetCursorPredicate(options.cursor ?? "", {
              timeColumn: "createdAt",
              idColumn: "id",
              idDirection: "desc",
            }),
          ),
        )
        .execute();
    },

    pendingDetailForUser(userId: string, id: string) {
      return db
        .selectFrom("cardSubmissions")
        .innerJoin("candidateCards", "candidateCards.id", "cardSubmissions.candidateCardId")
        .where("cardSubmissions.id", "=", id)
        .where("cardSubmissions.userId", "=", userId)
        .where("cardSubmissions.status", "=", "pending")
        .where("cardSubmissions.withdrawnAt", "is", null)
        .select(submittedCardColumns)
        .select(untouchedSubmission().as("withdrawable"))
        .select((eb) =>
          jsonArrayFrom(
            eb
              .selectFrom("candidatePrintings")
              .select(submittedPrintingColumns)
              .whereRef("candidatePrintings.candidateCardId", "=", "candidateCards.id")
              .orderBy("candidatePrintings.createdAt")
              .orderBy("candidatePrintings.id")
              .select((printing) => [
                jsonObjectFrom(
                  printing
                    .selectFrom("candidatePrintings as otherSide")
                    .innerJoin(
                      "candidateCards as otherCard",
                      "otherCard.id",
                      "otherSide.candidateCardId",
                    )
                    .select(otherSideColumns)
                    .whereRef("otherSide.pairId", "=", "candidatePrintings.pairId")
                    .whereRef("otherSide.id", "!=", "candidatePrintings.id")
                    .where("otherCard.submittedByUserId", "=", userId)
                    .select((side) =>
                      jsonObjectFrom(
                        side
                          .selectFrom("candidateCards")
                          .select(submittedCardColumns)
                          .whereRef("candidateCards.id", "=", "otherSide.candidateCardId"),
                      )
                        .$notNull()
                        .as("card"),
                    ),
                ).as("otherSide"),
              ]),
          ).as("printings"),
        )
        .executeTakeFirst();
    },

    async pendingSidePhotoUrl(userId: string, id: string, sideId: string): Promise<string | null> {
      const row = await db
        .selectFrom("cardSubmissions")
        .innerJoin(
          "candidatePrintings as own",
          "own.candidateCardId",
          "cardSubmissions.candidateCardId",
        )
        .innerJoin("candidatePrintings as side", (join) =>
          join.on((eb) =>
            eb.or([
              eb("side.id", "=", eb.ref("own.id")),
              eb("side.pairId", "=", eb.ref("own.pairId")),
            ]),
          ),
        )
        .innerJoin("candidateCards as sideCard", "sideCard.id", "side.candidateCardId")
        .where("cardSubmissions.id", "=", id)
        .where("cardSubmissions.userId", "=", userId)
        .where("cardSubmissions.status", "=", "pending")
        .where("side.id", "=", sideId)
        .where("sideCard.submittedByUserId", "=", userId)
        .select("side.imageUrl")
        .executeTakeFirst();
      return row?.imageUrl ?? null;
    },

    /** Hold the ledger row for the whole withdrawal or admin review. */
    lockByCandidateCardId(candidateCardId: string) {
      return db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("candidateCardId", "=", candidateCardId)
        .forUpdate()
        .executeTakeFirst();
    },

    lockForUser(userId: string, id: string) {
      return db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("id", "=", id)
        .where("userId", "=", userId)
        .where("withdrawnAt", "is", null)
        .forUpdate()
        .executeTakeFirst();
    },

    /** Lock the exact staging rows that can be reviewed, including paired sides. */
    async lockSubmissionStaging(candidateCardId: string): Promise<string[]> {
      const printings = await db
        .selectFrom("candidatePrintings")
        .select("candidateCardId")
        .where((eb) => ofSubmission(eb, candidateCardId))
        .execute();
      const ids = [...new Set([candidateCardId, ...printings.map((row) => row.candidateCardId)])];
      // Cards before printings, the order the admin check updates them in.
      await db
        .selectFrom("candidateCards")
        .select("id")
        .where("id", "in", ids)
        .orderBy("id")
        .forUpdate()
        .execute();
      await db
        .selectFrom("candidatePrintings")
        .select("id")
        .where((eb) => ofSubmission(eb, candidateCardId))
        .orderBy("id")
        .forUpdate()
        .execute();
      return ids;
    },

    async withdraw(id: string, now: Date): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({ withdrawnAt: now, candidateCardId: null, note: null, proposedDiff: [] })
        .where("id", "=", id)
        .execute();
    },

    async summaryForUser(userId: string): Promise<{ pending: number; accepted: number }> {
      const rows = await db
        .selectFrom("cardSubmissions")
        .select((eb) => ["status", eb.fn.countAll<string>().as("count")])
        .where("userId", "=", userId)
        .where("withdrawnAt", "is", null)
        .where("status", "in", ["pending", "accepted"])
        .groupBy("status")
        .execute();

      const counts = { pending: 0, accepted: 0 };
      for (const row of rows) {
        if (row.status === "pending" || row.status === "accepted") {
          counts[row.status] = Number(row.count);
        }
      }
      return counts;
    },

    /**
     * Resolve a submission from the candidate's natural key, which is all the
     * ignore path has to work with.
     */
    async getByExternalId(provider: string, externalId: string): Promise<CardSubmissionRow | null> {
      const row = await db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("provider", "=", provider)
        .where("externalId", "=", externalId)
        .where("withdrawnAt", "is", null)
        .executeTakeFirst();
      return row ?? null;
    },

    /**
     * The check verbs pass the candidates they just touched; most will be
     * scraped providers with no ledger row at all.
     */
    async pendingByCandidateCardIds(candidateCardIds: string[]): Promise<CardSubmissionRow[]> {
      if (candidateCardIds.length === 0) {
        return [];
      }
      const rows = await db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("candidateCardId", "in", candidateCardIds)
        .where("status", "=", "pending")
        .execute();
      return rows;
    },

    /**
     * Backs the bulk "check this whole provider" admin action, which settles
     * submissions without naming the candidates it touched.
     */
    async pendingByProvider(provider: string): Promise<CardSubmissionRow[]> {
      const rows = await db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("provider", "=", provider)
        .where("status", "=", "pending")
        .execute();
      return rows;
    },

    pendingReviewQueueRows(): Promise<PendingReviewQueueRow[]> {
      return db
        .selectFrom("cardSubmissions as cs")
        .innerJoin("candidateCards as cc", "cc.id", "cs.candidateCardId")
        .leftJoin("users as u", "u.id", "cc.submittedByUserId")
        .select([
          "cs.id",
          "cs.kind",
          "cs.provider",
          "cs.cardName",
          "cs.note",
          "cs.proposedDiff",
          "cs.createdAt",
          "cc.id as candidateCardId",
          "cc.normName",
          "u.name as submitterName",
          sql<number>`(
            select count(*) from candidate_printings cp
            where cp.candidate_card_id = cc.id
              and cp.checked_at is null
              and ${notIgnoredPrinting("cp", "cc")}
          )::int`.as("uncheckedPrintings"),
          sql<number>`(
            select count(*) from candidate_printings cp
            where cp.candidate_card_id = cc.id
              and cp.printing_id is null
              and ${notIgnoredPrinting("cp", "cc")}
          )::int`.as("newPrintings"),
        ])
        .where("cs.status", "=", "pending")
        .where(notIgnoredCard("cc"))
        .where(notHiddenSource("cc"))
        .execute();
    },

    async getById(id: string): Promise<CardSubmissionRow | null> {
      const row = await db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
      return row ?? null;
    },

    /**
     * Any status, not just pending: the admin's reply dialog has to show a
     * note already written on a settled submission.
     */
    async getByCandidateCardId(candidateCardId: string): Promise<CardSubmissionRow | null> {
      const row = await db
        .selectFrom("cardSubmissions")
        .selectAll()
        .where("candidateCardId", "=", candidateCardId)
        .executeTakeFirst();
      return row ?? null;
    },

    /**
     * Stamp an outcome. `resolvedAt` is required by a CHECK for any non-pending
     * status, so it is not optional here either.
     */
    async resolve(
      id: string,
      values: {
        status: Exclude<CardSubmissionStatus, "pending">;
        resolvedAt: Date;
        resolvedByUserId?: string | null;
        acceptedCardId?: string | null;
      },
    ): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({
          status: values.status,
          resolvedAt: values.resolvedAt,
          resolvedByUserId: values.resolvedByUserId ?? null,
          acceptedCardId: values.acceptedCardId ?? null,
        })
        .where("id", "=", id)
        .where("withdrawnAt", "is", null)
        .execute();
    },

    /**
     * Return a submission to the queue. Unignoring is the only path here, so a
     * misclick on reject is recoverable and the contributor's page follows.
     * Clears the accepted card but keeps any note the admin wrote.
     */
    /** Recording the admin also ends the contributor's chance to withdraw. */
    async setCard(
      id: string,
      card: { name: string; slug: string },
      adminUserId: string,
    ): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({ cardName: card.name, cardSlug: card.slug, resolvedByUserId: adminUserId })
        .where("id", "=", id)
        .execute();
    },

    async credit(id: string, cardId: string): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({ acceptedCardId: cardId })
        .where("id", "=", id)
        .where("status", "=", "pending")
        .where("acceptedCardId", "is", null)
        .execute();
    },

    async resolvePending(
      id: string,
      values: {
        status: Exclude<CardSubmissionStatus, "pending">;
        resolvedAt: Date;
        resolvedByUserId: string;
        acceptedCardId: string | null;
      },
    ): Promise<boolean> {
      const rows = await db
        .updateTable("cardSubmissions")
        .set(values)
        .where("id", "=", id)
        .where("status", "=", "pending")
        .where("withdrawnAt", "is", null)
        .returning("id")
        .execute();
      return rows.length > 0;
    },

    async reopen(id: string): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({ status: "pending", resolvedAt: null, acceptedCardId: null })
        .where("id", "=", id)
        .execute();
    },

    /**
     * Write the contributor-visible reason and note. Deliberately independent
     * of {@link resolve} so the admin can write it before or after the outcome
     * lands, and edit or clear it afterwards.
     */
    async setResolutionMessage(
      id: string,
      values: {
        reason: CardSubmissionReason | null;
        note: string | null;
        resolvedByUserId: string;
      },
    ): Promise<void> {
      await db
        .updateTable("cardSubmissions")
        .set({
          resolutionReason: values.reason,
          resolutionNote: values.note,
          resolvedByUserId: values.resolvedByUserId,
        })
        .where("id", "=", id)
        .execute();
    },

    async liveCardByNormName(normName: string): Promise<{ id: string; slug: string } | null> {
      const result = await sql<{ id: string; slug: string }>`
        select live_card.id, live_card.slug from (${liveCardForNorm(sql.val(normName))}) live_card
      `.execute(db);
      return result.rows[0] ?? null;
    },

    /**
     * The live catalog values a submission is compared against, for both the
     * submit-time `proposed_diff` and the review-time recomputation.
     *
     * `cardId` is null for a submission that matched no card, in which case
     * only the printing lookup runs (by short code across the whole catalog),
     * so a new-card submission whose printings already exist elsewhere still
     * compares against them.
     */
    async liveSnapshot(
      cardId: string | null,
      lookup: { shortCodes: string[]; printingIds: string[] },
    ): Promise<{ snapshot: LiveSnapshot; cardSlug: string | null }> {
      const cardRow = cardId
        ? ((await db
            .selectFrom("cards")
            .select(["slug", "name", "might", "energy", "power", "mightBonus", "tags"])
            .select(primaryCardTypeSql("cards.id").as("type"))
            .select([
              sql<
                string[]
              >`coalesce((select array_agg(super_type_slug order by super_type_slug) from card_super_types where card_id = cards.id), '{}')`.as(
                "superTypes",
              ),
              sql<
                string[]
              >`coalesce((select array_agg(domain_slug order by sort_order) from card_domains where card_id = cards.id), '{}')`.as(
                "domains",
              ),
            ])
            .where("id", "=", cardId)
            .executeTakeFirst()) ?? null)
        : null;
      const card = cardRow
        ? {
            name: cardRow.name,
            type: cardRow.type,
            might: cardRow.might,
            energy: cardRow.energy,
            power: cardRow.power,
            mightBonus: cardRow.mightBonus,
            tags: cardRow.tags,
            superTypes: cardRow.superTypes,
            domains: cardRow.domains,
          }
        : null;

      const printings = new Map<string, LivePrintingSnapshot>();
      const printingsById = new Map<string, LivePrintingSnapshot[]>();
      const { shortCodes, printingIds } = lookup;
      if (shortCodes.length > 0 || printingIds.length > 0) {
        const upperCodes = shortCodes.map((code) => code.toUpperCase());
        const rows = await joinPublicFaceImage(
          db.selectFrom("printingSidesOrdered as p"),
          "p.faceId",
        )
          .select([
            "p.printingId",
            "p.shortCode",
            "p.finish",
            "p.markerSlugs",
            "p.rarity",
            "p.artist",
            "p.artVariant",
            "p.size",
            "p.isSigned",
            "p.isOvernumbered",
            "p.flavorText",
            "p.printedRulesText",
            "p.printedEffectText",
            "p.printedName",
            "p.language",
            "pimg.id as imageId",
          ])
          .where((eb) =>
            eb.or([
              // Compared case-insensitively on both sides: source casing drifts
              // ("VEN-sp3" vs "VEN-SP3") and the link key already uppercases.
              cardId === null
                ? sql<boolean>`upper(p.short_code) = ANY(${upperCodes})`
                : sql<boolean>`(upper(p.short_code) = ANY(${upperCodes}) and p.card_id = ${cardId})`,
              ...(printingIds.length > 0 ? [eb("p.printingId", "in", printingIds)] : []),
            ]),
          )
          .orderBy("p.position")
          .execute();
        const requestedIds = new Set(printingIds);
        for (const row of rows) {
          // Keyed by the full printing identity, not the short code: eight rows
          // can share one short code across finishes and languages, and keying
          // by it alone silently kept only the last.
          const key = buildPrintingLinkKey({
            shortCode: row.shortCode,
            finish: row.finish,
            markerSlugs: row.markerSlugs,
            language: row.language,
          });
          const side: LivePrintingSnapshot = {
            key,
            shortCode: row.shortCode,
            finish: row.finish,
            markerSlugs: row.markerSlugs,
            rarity: row.rarity,
            artist: row.artist,
            artVariant: row.artVariant,
            size: row.size,
            isSigned: row.isSigned,
            isOvernumbered: row.isOvernumbered,
            flavorText: row.flavorText,
            printedRulesText: row.printedRulesText,
            printedEffectText: row.printedEffectText,
            printedName: row.printedName,
            language: row.language,
            // "Has artwork the site can actually show", which is the thing an
            // image suggestion is offering to fix.
            hasImage: row.imageId !== null,
          };
          printings.set(buildSizedPrintingLinkKey(row), side);
          if (requestedIds.has(row.printingId)) {
            printingsById.set(row.printingId, [...(printingsById.get(row.printingId) ?? []), side]);
          }
        }
      }

      return { snapshot: { card, printings, printingsById }, cardSlug: cardRow?.slug ?? null };
    },

    // Group collections drop out on their own: `collections.user_id` is null on them.
    async missingImagesForUser(userId: string): Promise<MissingImagePrinting[]> {
      const rows = await db
        .selectFrom("copies as cp")
        .innerJoin("collections as col", "col.id", "cp.collectionId")
        .innerJoin("printingSidesOrdered as p", "p.printingId", "cp.printingId")
        .innerJoin("cards as c", "c.id", "p.cardId")
        .innerJoin("sets as s", "s.id", "p.setId")
        .select((eb) => [
          "p.printingId",
          sql<1 | 2>`p.position`.as("side"),
          "p.faceId",
          "p.shortCode",
          "c.slug as cardSlug",
          "c.name as cardName",
          "s.slug as setSlug",
          "s.name as setName",
          "p.publicCode",
          "p.finish",
          "p.language",
          eb.fn.countAll<string>().as("copies"),
        ])
        .where("col.userId", "=", userId)
        .where((eb) => eb.not(hasActiveFaceImage("p.faceId")))
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("candidatePrintings as cnp")
                .innerJoin("cardSubmissions as cs", "cs.candidateCardId", "cnp.candidateCardId")
                .innerJoin("printings as pr", "pr.id", "cnp.printingId")
                .innerJoin("faces as f1", "f1.id", "pr.face1Id")
                .leftJoin("faces as f2", "f2.id", "pr.face2Id")
                .select("cnp.id")
                // Same side choice as `faceForShortCode` when the image is accepted.
                .where(
                  sql<boolean>`p.face_id = CASE WHEN upper(cnp.short_code) = upper(f2.short_code)
                    AND upper(cnp.short_code) <> upper(f1.short_code) THEN f2.id ELSE f1.id END`,
                )
                .where("cs.kind", "=", "image")
                .where("cs.status", "=", "pending"),
            ),
          ),
        )
        .groupBy([
          "p.printingId",
          "p.position",
          "p.faceId",
          "p.shortCode",
          "c.slug",
          "c.name",
          "s.slug",
          "s.name",
          "s.sortOrder",
          "p.publicCode",
          "p.finish",
          "p.language",
        ])
        .orderBy("s.sortOrder", "asc")
        .orderBy("p.publicCode", "asc")
        .execute();

      const byFace = new Map<string, MissingImagePrinting>();
      for (const { faceId, ...row } of rows) {
        const seen = byFace.get(faceId);
        if (seen) {
          seen.copies += Number(row.copies);
        } else {
          byFace.set(faceId, { ...row, copies: Number(row.copies) });
        }
      }
      return [...byFace.values()];
    },

    /** Photos of a submission: its own printings and the sides paired with them. */
    async candidatePrintingImageUrls(candidateCardId: string): Promise<string[]> {
      const rows = await db
        .selectFrom("candidatePrintings")
        .select("imageUrl")
        .where((eb) => ofSubmission(eb, candidateCardId))
        .where("imageUrl", "is not", null)
        .execute();
      return rows.map((row) => row.imageUrl as string);
    },

    async candidateImageUrlsInUse(
      imageUrls: string[],
      exceptCandidateCardId?: string,
    ): Promise<Set<string>> {
      if (imageUrls.length === 0) {
        return new Set();
      }
      const rows = await db
        .selectFrom("candidatePrintings")
        .select("imageUrl")
        .where("imageUrl", "in", imageUrls)
        .$if(exceptCandidateCardId !== undefined, (qb) =>
          qb.where((eb) => eb.not(ofSubmission(eb, exceptCandidateCardId ?? ""))),
        )
        .execute();
      return new Set(rows.map((row) => row.imageUrl as string));
    },

    // Counts the submissions ledger, not `candidate_cards`: purging staging must not reset a user's daily cap.
    async recentWindowByUser(
      userId: string,
      since: Date,
    ): Promise<{ count: number; oldestAt: Date | null }> {
      const row = await db
        .selectFrom("cardSubmissions")
        .select((eb) => [
          eb.fn.countAll<string>().as("count"),
          eb.fn.min("createdAt").as("oldestAt"),
        ])
        .where("userId", "=", userId)
        .where("createdAt", ">=", since)
        .executeTakeFirst();
      return { count: row ? Number(row.count) : 0, oldestAt: row?.oldestAt ?? null };
    },

    async hasAcceptedByUser(userId: string): Promise<boolean> {
      const row = await db
        .selectFrom("cardSubmissions")
        .select("id")
        .where("userId", "=", userId)
        .where("status", "=", "accepted")
        .limit(1)
        .executeTakeFirst();
      return row !== undefined;
    },
  };
}

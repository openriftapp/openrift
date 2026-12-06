import { WellKnown } from "@openrift/shared/well-known";
import type { Insertable, Kysely, Selectable, Updateable } from "kysely";

import type { Database } from "../../../db/tables.js";
import type {
  CandidateCardsTable,
  CandidatePrintingsTable,
} from "../../../db/tables/candidates.js";
import { lockKey } from "../../../repositories/query-helpers.js";
import { isSubmissionOwnSide } from "./candidate-cards-shared.js";

type Db = Kysely<Database>;

/** Pass a transaction: ingestion must be all-or-nothing. */
export function ingestRepo(db: Db) {
  return {
    /**
     * `extraData` comes back as the parsed object the ingest diff compares
     * against — jsonb params are passed as plain values and postgres.js does
     * the serializing, so nothing writes JSON text into the column for a read
     * to undo.
     */
    async allCandidateCardsForProvider(
      provider: string,
    ): Promise<Selectable<CandidateCardsTable>[]> {
      return await db
        .selectFrom("candidateCards")
        .selectAll()
        .where("provider", "=", provider)
        .execute();
    },

    allCardNorms(): Promise<{ id: string; normName: string }[]> {
      return db.selectFrom("cards").select(["id", "normName"]).execute();
    },

    allCardNameAliases(): Promise<{ normName: string; cardId: string }[]> {
      return db.selectFrom("cardNameAliases").select(["normName", "cardId"]).execute();
    },

    /** The whole catalog as `inferChosenChampion` reads it: one row per card. */
    allCardChampionFacts(): Promise<
      { id: string; tags: string[]; isChampion: boolean; maxCopiesOverride: number | null }[]
    > {
      return db
        .selectFrom("cards")
        .select((eb) => [
          "cards.id",
          "cards.tags",
          "cards.maxCopiesOverride",
          eb
            .exists(
              eb
                .selectFrom("cardSuperTypes")
                .select("cardSuperTypes.cardId")
                .whereRef("cardSuperTypes.cardId", "=", "cards.id")
                .where("cardSuperTypes.superTypeSlug", "=", WellKnown.superType.CHAMPION),
            )
            .$castTo<boolean>()
            .as("isChampion"),
        ])
        .execute();
    },

    allPrintingKeys(): Promise<
      {
        id: string;
        faceId: string;
        cardId: string;
        shortCode: string;
        finish: string;
        markerSlugs: string[];
        language: string;
        size: string;
      }[]
    > {
      return db
        .selectFrom("printingSidesOrdered")
        .select([
          "printingId as id",
          "faceId",
          "cardId",
          "shortCode",
          "finish",
          "markerSlugs",
          "language",
          "size",
        ])
        .execute();
    },

    /** The rows paired with the given rows, each with `pairedWith` naming the given row. */
    pairedRows(ids: string[]): Promise<
      (Selectable<CandidatePrintingsTable> & {
        pairedWith: string;
        cardName: string;
        normName: string;
      })[]
    > {
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidatePrintings as own", (join) =>
          join.onRef("own.pairId", "=", "cp.pairId").onRef("own.id", "<>", "cp.id"),
        )
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .selectAll("cp")
        .select(["own.id as pairedWith", "cc.name as cardName", "cc.normName"])
        .where("own.id", "in", ids)
        .execute();
    },

    /** The candidate cards holding the sides paired with a submission's own rows. */
    pairedCards(
      candidateCardId: string,
    ): Promise<
      { id: string; provider: string; externalId: string; normName: string; pairedWith: string }[]
    > {
      return db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidatePrintings as own", (join) =>
          join.onRef("own.pairId", "=", "cp.pairId").onRef("own.id", "<>", "cp.id"),
        )
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .select(["cc.id", "cc.provider", "cc.externalId", "cc.normName", "own.id as pairedWith"])
        .where("own.candidateCardId", "=", candidateCardId)
        .where("cp.candidateCardId", "<>", candidateCardId)
        .execute();
    },

    facesByIds(ids: string[]): Promise<
      {
        id: string;
        cardId: string;
        cardName: string;
        language: string;
        shortCode: string;
        publicCode: string;
        finish: string;
        setSlug: string;
        setName: string;
        rarity: string;
        artVariant: string;
        artist: string;
        printedName: string | null;
        printedRulesText: string | null;
        printedEffectText: string | null;
        flavorText: string | null;
        printedYear: number | null;
        size: string | null;
        isSigned: boolean;
        isOvernumbered: boolean;
        markerSlugs: string[];
      }[]
    > {
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("faces")
        .innerJoin("sets", "sets.id", "faces.setId")
        .innerJoin("cards", "cards.id", "faces.cardId")
        .select([
          "faces.id",
          "faces.cardId",
          "cards.name as cardName",
          "faces.language",
          "faces.shortCode",
          "faces.publicCode",
          "faces.finish",
          "sets.slug as setSlug",
          "sets.name as setName",
          "faces.rarity",
          "faces.artVariant",
          "faces.artist",
          "faces.printedName",
          "faces.printedRulesText",
          "faces.printedEffectText",
          "faces.flavorText",
          "faces.printedYear",
          "faces.isSigned",
          "faces.isOvernumbered",
          "faces.markerSlugs",
          (eb) =>
            eb
              .selectFrom("printings")
              .select("printings.size")
              .where((w) =>
                w.or([
                  w("printings.face1Id", "=", w.ref("faces.id")),
                  w("printings.face2Id", "=", w.ref("faces.id")),
                ]),
              )
              .orderBy("printings.id")
              .limit(1)
              .as("size"),
        ])
        .where("faces.id", "in", ids)
        .execute();
    },

    printingSideCards(printingIds: string[]): Promise<{ printingId: string; cardId: string }[]> {
      if (printingIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("printingSidesOrdered")
        .select(["printingId", "cardId"])
        .where("printingId", "in", printingIds)
        .execute();
    },

    async candidatePrintingsByCandidateCardIds(
      candidateCardIds: string[],
    ): Promise<Selectable<CandidatePrintingsTable>[]> {
      const rows = await db
        .selectFrom("candidatePrintings")
        .selectAll()
        .where("candidateCardId", "in", candidateCardIds)
        .execute();
      return rows;
    },

    allLinkedCandidatePrintings(): Promise<
      {
        id: string;
        printingId: string;
        shortCode: string;
        finish: string | null;
        rarity: string | null;
        markerSlugs: string[];
        language: string | null;
        externalId: string;
        size: string | null;
        cardName: string;
        provider: string;
      }[]
    > {
      return db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.shortCode",
          "cp.finish",
          "cp.rarity",
          "cp.markerSlugs",
          "cp.language",
          "cp.size",
          "cp.externalId",
          "cc.name as cardName",
          "cc.provider",
        ])
        .where("cp.printingId", "is not", null)
        .$narrowType<{ printingId: string }>()
        .orderBy("cc.provider")
        .orderBy("cc.name")
        .orderBy("cp.shortCode")
        .execute();
    },

    async movePrintingLinkPin(pin: {
      provider: string;
      externalId: string;
      fromFinish: string | null;
      toFinish: string | null;
    }): Promise<void> {
      const from = pin.fromFinish ?? "";
      const to = pin.toFinish ?? "";
      if (from === to) {
        return;
      }
      const byKey = (finish: string) =>
        db
          .selectFrom("printingLinkOverrides")
          .select("printingId")
          .where("provider", "=", pin.provider)
          .where("externalId", "=", pin.externalId)
          .where("finish", "=", finish);
      const target = await byKey(to).executeTakeFirst();
      if (target) {
        await db
          .deleteFrom("printingLinkOverrides")
          .where("provider", "=", pin.provider)
          .where("externalId", "=", pin.externalId)
          .where("finish", "=", from)
          .execute();
        return;
      }
      await db
        .updateTable("printingLinkOverrides")
        .set({ finish: to })
        .where("provider", "=", pin.provider)
        .where("externalId", "=", pin.externalId)
        .where("finish", "=", from)
        .execute();
    },

    candidatePrintingForRelink(id: string): Promise<
      | {
          id: string;
          printingId: string | null;
          shortCode: string;
          finish: string | null;
          rarity: string | null;
          markerSlugs: string[];
          language: string | null;
          externalId: string;
          size: string | null;
          cardName: string;
          provider: string;
          pairedFaceId: string | null;
        }
      | undefined
    > {
      return db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .select([
          "cp.id",
          "cp.printingId",
          "cp.shortCode",
          "cp.finish",
          "cp.rarity",
          "cp.markerSlugs",
          "cp.language",
          "cp.size",
          "cp.externalId",
          "cc.name as cardName",
          "cc.provider",
          (eb) =>
            eb
              .selectFrom("candidatePrintings as partner")
              .select("partner.faceId")
              .whereRef("partner.pairId", "=", "cp.pairId")
              .whereRef("partner.id", "<>", "cp.id")
              .as("pairedFaceId"),
        ])
        .where("cp.id", "=", id)
        .executeTakeFirst();
    },

    // Joined with the candidate card's name so the relink pass can resolve
    // the card by normalized name the same way ingest does.
    allUnlinkedCandidatePrintings(normName?: string): Promise<
      {
        id: string;
        shortCode: string;
        finish: string | null;
        rarity: string | null;
        markerSlugs: string[];
        language: string | null;
        externalId: string;
        size: string | null;
        cardName: string;
        provider: string;
        pairedFaceId: string | null;
      }[]
    > {
      let query = db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .select([
          "cp.id",
          "cp.shortCode",
          "cp.finish",
          "cp.rarity",
          "cp.markerSlugs",
          "cp.language",
          "cp.size",
          "cp.externalId",
          "cc.name as cardName",
          "cc.provider",
          (eb) =>
            eb
              .selectFrom("candidatePrintings as partner")
              .select("partner.faceId")
              .whereRef("partner.pairId", "=", "cp.pairId")
              .whereRef("partner.id", "<>", "cp.id")
              .as("pairedFaceId"),
        ])
        .where("cp.printingId", "is", null)
        // A paired side links only through its submission's own side, and only when its
        // partner is a face the catalog has: a described partner makes the pair new.
        .where((eb) =>
          eb.or([
            eb("cp.pairId", "is", null),
            eb.and([
              isSubmissionOwnSide("cp"),
              eb.exists(
                eb
                  .selectFrom("candidatePrintings as partner")
                  .select("partner.id")
                  .whereRef("partner.pairId", "=", "cp.pairId")
                  .whereRef("partner.id", "<>", "cp.id")
                  .where("partner.faceId", "is not", null),
              ),
            ]),
          ]),
        );
      if (normName !== undefined) {
        query = query.where("cc.normName", "=", normName);
      }
      return query.execute();
    },

    ignoredCandidateCards(provider: string): Promise<{ externalId: string }[]> {
      return db
        .selectFrom("ignoredCandidateCards")
        .select(["provider", "externalId"])
        .where("provider", "=", provider)
        .execute();
    },

    allPrintingLinkOverrides(): Promise<
      { externalId: string; finish: string; provider: string; printingId: string }[]
    > {
      return db
        .selectFrom("printingLinkOverrides")
        .select(["externalId", "finish", "provider", "printingId"])
        .execute();
    },

    ignoredCandidatePrintings(
      provider: string,
    ): Promise<{ externalId: string; finish: string | null }[]> {
      return db
        .selectFrom("ignoredCandidatePrintings")
        .select(["provider", "externalId", "finish"])
        .where("provider", "=", provider)
        .execute();
    },

    /**
     * Backs the per-user daily submission cap. Counts only rows still present
     * in `candidate_cards` (pending review) — accepted/rejected submissions
     * have left the table, a deliberate leniency toward contributors whose
     * earlier submissions were already processed.
     */
    async countRecentSubmissionsByUser(userId: string, since: Date): Promise<number> {
      const row = await db
        .selectFrom("candidateCards")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .where("submittedByUserId", "=", userId)
        .where("createdAt", ">=", since)
        .executeTakeFirst();
      return row ? Number(row.count) : 0;
    },

    /** Call inside a transaction. */
    async lockCardAndMetaSubmissions(userId: string): Promise<void> {
      await lockKey(db, `card-and-meta-submissions:${userId}`);
    },

    async updateCandidateCard(id: string, updates: Updateable<CandidateCardsTable>): Promise<void> {
      await db.updateTable("candidateCards").set(updates).where("id", "=", id).execute();
    },

    async insertCandidateCard(values: Insertable<CandidateCardsTable>): Promise<string> {
      const inserted = await db
        .insertInto("candidateCards")
        .values(values)
        .returning("id")
        .executeTakeFirstOrThrow();
      return inserted.id;
    },

    async updateCandidatePrinting(
      id: string,
      updates: Updateable<CandidatePrintingsTable>,
    ): Promise<void> {
      await db.updateTable("candidatePrintings").set(updates).where("id", "=", id).execute();
    },

    async insertCandidatePrinting(values: Insertable<CandidatePrintingsTable>): Promise<string> {
      const inserted = await db
        .insertInto("candidatePrintings")
        .values(values)
        .returning("id")
        .executeTakeFirstOrThrow();
      return inserted.id;
    },

    async deleteCandidateCards(ids: string[]): Promise<void> {
      if (ids.length === 0) {
        return;
      }
      await db.deleteFrom("candidateCards").where("id", "in", ids).execute();
    },

    async deleteCandidatePrintings(ids: string[]): Promise<void> {
      if (ids.length === 0) {
        return;
      }
      await db.deleteFrom("candidatePrintings").where("id", "in", ids).execute();
    },
  };
}

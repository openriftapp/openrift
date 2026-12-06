import type { ArtVariant, Finish, Rarity } from "@openrift/shared/types/enums";
import type { Kysely, Selectable, Updateable, UpdateResult } from "kysely";

import type { Database } from "../../../db/tables.js";
import type { CandidatePrintingsTable } from "../../../db/tables/candidates.js";

export function candidateCardWritesRepo(db: Kysely<Database>) {
  return {
    patchCandidatePrinting(
      id: string,
      updates: Updateable<CandidatePrintingsTable>,
    ): Promise<UpdateResult> {
      return db
        .updateTable("candidatePrintings")
        .set(updates)
        .where("id", "=", id)
        .executeTakeFirst();
    },

    /** Both sides of a contributor's pair go together, and so do cards they leave empty. */
    async deleteCandidatePrinting(id: string): Promise<boolean> {
      const sides = await db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidatePrintings as own", "own.pairId", "cp.pairId")
        .select(["cp.id", "cp.candidateCardId"])
        .where("own.id", "=", id)
        .where("cp.id", "<>", id)
        .execute();
      const result = await db
        .deleteFrom("candidatePrintings")
        .where("id", "in", [id, ...sides.map((side) => side.id)])
        .executeTakeFirst();
      const cardIds = sides.map((side) => side.candidateCardId);
      if (cardIds.length > 0) {
        await db
          .deleteFrom("candidateCards")
          .where("id", "in", cardIds)
          .where(({ not, exists, selectFrom }) =>
            not(
              exists(
                selectFrom("candidatePrintings as left_over")
                  .select("left_over.id")
                  .whereRef("left_over.candidateCardId", "=", "candidateCards.id"),
              ),
            ),
          )
          .execute();
      }
      return result.numDeletedRows > 0n;
    },

    getCandidatePrintingById(id: string): Promise<Selectable<CandidatePrintingsTable> | undefined> {
      return db
        .selectFrom("candidatePrintings")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst();
    },

    async copyCandidatePrinting(
      ps: Selectable<CandidatePrintingsTable>,
      target: {
        id: string;
        rarity: string | null;
        artVariant: string | null;
        isSigned: boolean;
        isOvernumbered: boolean;
        markerSlugs: string[];
        finish: string;
      },
    ): Promise<void> {
      await db
        .insertInto("candidatePrintings")
        .values({
          candidateCardId: ps.candidateCardId,
          printingId: target.id,
          shortCode: ps.shortCode,
          setId: ps.setId,
          setName: ps.setName,
          rarity: target.rarity as Rarity | null,
          artVariant: target.artVariant as ArtVariant | null,
          isSigned: target.isSigned,
          isOvernumbered: target.isOvernumbered,
          markerSlugs: target.markerSlugs,
          finish: target.finish as Finish,
          artist: ps.artist,
          publicCode: ps.publicCode,
          printedRulesText: ps.printedRulesText,
          printedEffectText: ps.printedEffectText,
          imageUrl: ps.imageUrl,
          flavorText: ps.flavorText,
          externalId: `${ps.externalId ?? ps.shortCode}-copy-${Date.now()}`,
          extraData: ps.extraData,
        })
        .execute();
    },

    async deleteByProvider(provider: string): Promise<number> {
      const result = await db
        .deleteFrom("candidateCards")
        .where("provider", "=", provider)
        .executeTakeFirstOrThrow();
      return Number(result.numDeletedRows);
    },
  };
}

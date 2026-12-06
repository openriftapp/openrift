import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import type { CardFace } from "@openrift/shared/types/enums";
import { WellKnown } from "@openrift/shared/well-known";
import type { Kysely, Selectable } from "kysely";
import { sql } from "kysely";

import { translatedCandidateTags } from "../../../db/helpers.js";
import type { Database } from "../../../db/tables.js";
import type {
  CandidateCardsTable,
  CandidatePrintingsTable,
} from "../../../db/tables/candidates.js";
import type { CardsTable } from "../../../db/tables/catalog.js";
import { cardNameKeys } from "../../../lib/card-names.js";
import { cardNameKeysSql } from "../../../repositories/candidate-card-sql.js";
import {
  acceptableCandidatePrinting,
  CANONICAL_CANDIDATE_PRINTING_ORDER,
  notHiddenSource,
  notIgnoredCard,
  notIgnoredPrinting,
  notAPairedSide,
  notAPairedSideCard,
} from "./candidate-cards-shared.js";

export interface PairedSideColumns {
  pairedId: string | null;
  pairedFaceId: string | null;
  pairedCandidateName: string | null;
  pairedCardId: string | null;
  pairedCardName: string | null;
  pairedCardSlug: string | null;
  pairedPublicCode: string | null;
  pairedImageUrl: string | null;
  pairedRulesText: string | null;
  pairedArtist: string | null;
  pairedRarity: string | null;
  pairedPrintedName: string | null;
  pairedEffectText: string | null;
  pairedFlavorText: string | null;
  pairedArtVariant: string | null;
  pairedIsSigned: boolean | null;
  pairedIsOvernumbered: boolean | null;
  pairedMarkerSlugs: string[] | null;
  pairedPrintedYear: number | null;
}

export function candidateCardDetailRepo(db: Kysely<Database>) {
  return {
    cardBySlug(slug: string): Promise<Selectable<CardsTable> | undefined> {
      return db.selectFrom("cards").selectAll().where("slug", "=", slug).executeTakeFirst();
    },

    cardForDetailBySlug(
      slug: string,
    ): Promise<
      | (Pick<
          Selectable<CardsTable>,
          | "id"
          | "slug"
          | "name"
          | "normName"
          | "might"
          | "energy"
          | "power"
          | "mightBonus"
          | "keywords"
          | "tags"
          | "maxCopiesOverride"
          | "additionalLegendCount"
          | "comment"
        > & { domains: string[]; superTypes: string[]; types: string[] })
      | undefined
    > {
      return db
        .selectFrom("cards")
        .innerJoin("mvCardAggregates as mca", "mca.cardId", "cards.id")
        .select([
          "cards.id",
          "cards.slug",
          "cards.name",
          "cards.normName",
          "cards.might",
          "cards.energy",
          "cards.power",
          "cards.mightBonus",
          "cards.keywords",
          "cards.tags",
          "cards.maxCopiesOverride",
          "cards.additionalLegendCount",
          "cards.comment",
          "mca.domains",
          "mca.superTypes",
          "mca.types",
        ])
        .where("cards.slug", "=", slug)
        .executeTakeFirst();
    },

    cardErrataForDetail(cardId: string) {
      return db
        .selectFrom("cardErrata")
        .leftJoin("errataAnnouncements as ea", "ea.id", "cardErrata.announcementId")
        .select([
          "cardErrata.language",
          "cardErrata.announcementId",
          "cardErrata.correctedRulesText",
          "cardErrata.correctedEffectText",
          sql<string>`coalesce(ea.name, card_errata.source)`.as("source"),
          sql<string | null>`coalesce(ea.url, card_errata.source_url)`.as("sourceUrl"),
          sql<string | null>`coalesce(ea.published_on, card_errata.effective_date)`.as(
            "effectiveDate",
          ),
        ])
        .where("cardErrata.cardId", "=", cardId)
        .orderBy(sql`card_errata.language <> ${WellKnown.language.EN}`)
        .orderBy("cardErrata.language")
        .execute();
    },

    printingsForDetail(cardId: string) {
      return db
        .selectFrom("printingSidesOrdered")
        .select([
          "printingId as id",
          sql<1 | 2>`position`.as("side"),
          "faceId",
          "cardId",
          "setId",
          "shortCode",
          "rarity",
          "artVariant",
          "isSigned",
          "isOvernumbered",
          "markerSlugs",
          "finish",
          "size",
          "artist",
          "publicCode",
          "printedRulesText",
          "printedEffectText",
          "flavorText",
          "printedName",
          "printedYear",
          "language",
          "comment",
          "releasedAt",
          "releasePrecision",
          sql<string | null>`(
            select sr.released_at from set_releases sr
            where sr.set_id = printing_sides_ordered.set_id
              and sr.language = printing_sides_ordered.language
          )`.as("setReleasedAt"),
          sql<"day" | "month" | "quarter" | "year" | null>`(
            select sr.precision from set_releases sr
            where sr.set_id = printing_sides_ordered.set_id
              and sr.language = printing_sides_ordered.language
          )`.as("setReleasePrecision"),
          "announcedAt",
          "canonicalRank",
          "fallbackArtMode",
          "fallbackImageFileId",
        ])
        .where("cardId", "=", cardId)
        .orderBy("canonicalRank")
        .execute();
    },

    facesOfPrintings(printingIds: string[]) {
      return db
        .selectFrom("printingSidesOrdered as ps")
        .innerJoin("cards as c", "c.id", "ps.cardId")
        .select([
          "ps.printingId",
          sql<1 | 2>`ps.position`.as("side"),
          "ps.faceId",
          "ps.cardId",
          "c.name as cardName",
          "c.slug as cardSlug",
          "ps.shortCode",
          "ps.publicCode",
          sql<string | null>`(
            select coalesce(i.rehosted_url || '-full.webp', i.original_url)
            from face_images fi
            join image_files i on i.id = fi.image_file_id
            where fi.face_id = ps.face_id and fi.is_active
            limit 1
          )`.as("imageUrl"),
        ])
        .where("ps.printingId", "in", printingIds)
        .execute();
    },

    async candidatePrintingsForDetail(
      candidateCardIds: string[],
    ): Promise<
      (Pick<
        Selectable<CandidatePrintingsTable>,
        | "id"
        | "candidateCardId"
        | "printingId"
        | "shortCode"
        | "setId"
        | "setName"
        | "rarity"
        | "artVariant"
        | "isSigned"
        | "isOvernumbered"
        | "markerSlugs"
        | "distributionChannelSlugs"
        | "finish"
        | "size"
        | "artist"
        | "publicCode"
        | "printedRulesText"
        | "printedEffectText"
        | "imageUrl"
        | "imageFingerprint"
        | "flavorText"
        | "language"
        | "printedName"
        | "printedYear"
        | "releasedAt"
        | "releasePrecision"
        | "announcedAt"
        | "externalId"
        | "extraData"
        | "checkedAt"
        | "dismissedValues"
        | "pairId"
      > &
        PairedSideColumns)[]
    > {
      if (candidateCardIds.length === 0) {
        return [];
      }
      const query = db
        .selectFrom("candidatePrintings as ps")
        .innerJoin("candidateCards as cs_parent", "cs_parent.id", "ps.candidateCardId")
        .leftJoin("languages as l", "l.code", "ps.language")
        .leftJoin("sets as s", "s.slug", "ps.setId")
        .leftJoin("finishes as f", "f.slug", "ps.finish")
        .leftJoin("cardSizes as sz", "sz.slug", "ps.size")
        .leftJoin("candidatePrintings as partner", (join) =>
          join.onRef("partner.pairId", "=", "ps.pairId").onRef("partner.id", "<>", "ps.id"),
        )
        .leftJoin("faces as partner_face", "partner_face.id", "partner.faceId")
        .leftJoin(
          "candidateCards as partner_candidate",
          "partner_candidate.id",
          "partner.candidateCardId",
        )
        .leftJoin("cards as partner_card", (join) =>
          join.on((eb) =>
            eb.or([
              eb("partner_card.id", "=", eb.ref("partner_face.cardId")),
              eb.and([
                eb("partner_face.id", "is", null),
                eb("partner_card.normName", "=", eb.ref("partner_candidate.normName")),
              ]),
            ]),
          ),
        )
        .select([
          "ps.id",
          "ps.candidateCardId",
          "ps.printingId",
          "ps.shortCode",
          "ps.setId",
          "ps.setName",
          "ps.rarity",
          "ps.artVariant",
          "ps.isSigned",
          "ps.isOvernumbered",
          "ps.markerSlugs",
          "ps.distributionChannelSlugs",
          "ps.finish",
          "ps.size",
          "ps.artist",
          "ps.publicCode",
          "ps.printedRulesText",
          "ps.printedEffectText",
          "ps.imageUrl",
          "ps.imageFingerprint",
          "ps.flavorText",
          "ps.language",
          "ps.printedName",
          "ps.printedYear",
          "ps.releasedAt",
          "ps.releasePrecision",
          "ps.announcedAt",
          "ps.externalId",
          "ps.extraData",
          "ps.checkedAt",
          "ps.dismissedValues",
          "ps.pairId",
          "partner.id as pairedId",
          "partner.faceId as pairedFaceId",
          "partner_candidate.name as pairedCandidateName",
          "partner_card.id as pairedCardId",
          "partner_card.name as pairedCardName",
          "partner_card.slug as pairedCardSlug",
          "partner.publicCode as pairedPublicCode",
          "partner.imageUrl as pairedImageUrl",
          "partner.printedRulesText as pairedRulesText",
          "partner.artist as pairedArtist",
          "partner.rarity as pairedRarity",
          "partner.printedName as pairedPrintedName",
          "partner.printedEffectText as pairedEffectText",
          "partner.flavorText as pairedFlavorText",
          "partner.artVariant as pairedArtVariant",
          "partner.isSigned as pairedIsSigned",
          "partner.isOvernumbered as pairedIsOvernumbered",
          "partner.markerSlugs as pairedMarkerSlugs",
          "partner.printedYear as pairedPrintedYear",
        ])
        .where("ps.candidateCardId", "in", candidateCardIds)
        .where(notAPairedSide("ps"))
        .where(notIgnoredPrinting("ps", "cs_parent"))
        .where(notHiddenSource("cs_parent"));
      const rows = await CANONICAL_CANDIDATE_PRINTING_ORDER.reduce(
        (q, key) => q.orderBy(key),
        query,
      ).execute();
      return rows;
    },

    markerSlugsByIds(ids: string[]): Promise<{ id: string; slug: string }[]> {
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      return db.selectFrom("markers").select(["id", "slug"]).where("id", "in", ids).execute();
    },

    distributionChannelSlugsForPrintings(
      printingIds: string[],
    ): Promise<{ printingId: string; channelSlug: string }[]> {
      if (printingIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("printingDistributionChannels as pdc")
        .innerJoin("distributionChannels as dc", "dc.id", "pdc.channelId")
        .select(["pdc.printingId", "dc.slug as channelSlug"])
        .where("pdc.printingId", "in", printingIds)
        .execute();
    },

    printingImagesForDetail(printingIds: string[]): Promise<
      {
        id: string;
        printingId: string;
        imageFileId: string;
        face: CardFace;
        originalUrl: string | null;
        rehostedUrl: string | null;
        rotation: number;
        needsTrim: boolean;
        needsLevels: boolean;
        quad: ImageQuad | null;
        isActive: boolean;
        activateWhenRehosted: boolean;
        isReviewed: boolean;
        addedAt: Date;
        uploadedByName: string | null;
        fileInUseElsewhere: boolean;
        rehostAttempts: number | null;
        rehostError: string | null;
        rehostAttemptedAt: Date | null;
        fingerprint: string | null;
      }[]
    > {
      if (printingIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("printingSidesOrdered as s")
        .innerJoin("faceImages as fi", "fi.faceId", "s.faceId")
        .innerJoin("imageFiles as ci", "ci.id", "fi.imageFileId")
        .leftJoin("imageRehostFailures as rf", "rf.imageFileId", "ci.id")
        .select([
          "fi.id",
          "s.printingId",
          "fi.imageFileId",
          sql<CardFace>`CASE WHEN s.position = 1 THEN 'front' ELSE 'back' END`.as("face"),
          "ci.originalUrl",
          "ci.rehostedUrl",
          "ci.rotation",
          "ci.needsTrim",
          "ci.needsLevels",
          "ci.quad",
          "ci.fingerprint",
          "fi.isActive",
          "fi.isActivationPending as activateWhenRehosted",
          sql<boolean>`fi.reviewed_at IS NOT NULL`.as("isReviewed"),
          "fi.createdAt as addedAt",
          sql<string | null>`(
            select u.name
            from admin_events ae
            join users u on u.id = ae.actor_user_id
            where ae.action = 'image.upload'
              and ae.entity_type = 'image'
              and ae.entity_id = fi.id::text
            order by ae.created_at
            limit 1
          )`.as("uploadedByName"),
          (eb) =>
            eb
              .or([
                eb.exists(
                  eb
                    .selectFrom("faceImages as other")
                    .select(sql.lit(1).as("one"))
                    .whereRef("other.imageFileId", "=", "fi.imageFileId")
                    .whereRef("other.id", "<>", "fi.id")
                    .where("other.isActive", "=", true),
                ),
                eb.exists(
                  eb
                    .selectFrom("faces as pinning")
                    .select(sql.lit(1).as("one"))
                    .whereRef("pinning.fallbackImageFileId", "=", "fi.imageFileId"),
                ),
              ])
              .$castTo<boolean>()
              .as("fileInUseElsewhere"),
          "rf.attempts as rehostAttempts",
          "rf.lastError as rehostError",
          "rf.lastAttemptAt as rehostAttemptedAt",
        ])
        .where("s.printingId", "in", printingIds)
        .orderBy("fi.createdAt", "asc")
        .execute();
    },

    setInfoByIds(setIds: string[]): Promise<
      {
        id: string;
        slug: string;
        name: string;
        printedTotal: number | null;
      }[]
    > {
      if (setIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("sets")
        .select(["id", "slug", "name", "printedTotal"])
        .where("id", "in", setIds)
        .execute();
    },

    setPrintedTotalBySlugs(
      slugs: string[],
    ): Promise<{ slug: string; printedTotal: number | null }[]> {
      if (slugs.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("sets")
        .select(["slug", "printedTotal"])
        .where("slug", "in", slugs)
        .execute();
    },

    /** Unfiltered: no ignore/hidden exclusions. */
    allCandidatePrintingsForCandidateCards(
      candidateCardIds: string[],
    ): Promise<Selectable<CandidatePrintingsTable>[]> {
      if (candidateCardIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidatePrintings")
        .selectAll()
        .where("candidateCardId", "in", candidateCardIds)
        .execute();
    },

    acceptableCandidatePrintings(
      candidateCardIds: readonly string[],
    ): Promise<Selectable<CandidatePrintingsTable>[]> {
      if (candidateCardIds.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidatePrintings as cp")
        .innerJoin("candidateCards as cc", "cc.id", "cp.candidateCardId")
        .selectAll("cp")
        .where("cp.candidateCardId", "in", candidateCardIds)
        .where(acceptableCandidatePrinting("cp", "cc"))
        .orderBy("cp.shortCode")
        .orderBy("cp.id")
        .execute();
    },

    candidateCardsByNormName(normName: string): Promise<Selectable<CandidateCardsTable>[]> {
      if (normName === "") {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidateCards")
        .selectAll()
        .select(translatedCandidateTags("candidateCards").as("tags"))
        .where("candidateCards.normName", "=", normName)
        .where(notIgnoredCard("candidateCards"))
        .where(notHiddenSource("candidateCards"))
        .orderBy("provider")
        .execute();
    },

    /**
     * The submitter's email is deliberately not selected: this endpoint is
     * also reachable by card-review grant holders, who have no business
     * seeing contributor contact details.
     */
    async candidateCardsForDetail(
      normName: string | string[],
    ): Promise<
      (Pick<
        Selectable<CandidateCardsTable>,
        | "id"
        | "provider"
        | "name"
        | "types"
        | "superTypes"
        | "domains"
        | "might"
        | "energy"
        | "power"
        | "mightBonus"
        | "rulesText"
        | "effectText"
        | "tags"
        | "shortCode"
        | "externalId"
        | "extraData"
        | "checkedAt"
        | "dismissedValues"
        | "submittedByUserId"
        | "submissionNote"
      > & { submittedByName: string | null })[]
    > {
      const rows = await db
        .selectFrom("candidateCards")
        .leftJoin("users", "users.id", "candidateCards.submittedByUserId")
        .select([
          "candidateCards.id",
          "candidateCards.provider",
          "candidateCards.name",
          "candidateCards.types",
          "candidateCards.superTypes",
          "candidateCards.domains",
          "candidateCards.might",
          "candidateCards.energy",
          "candidateCards.power",
          "candidateCards.mightBonus",
          "candidateCards.rulesText",
          "candidateCards.effectText",
          translatedCandidateTags("candidateCards").as("tags"),
          "candidateCards.shortCode",
          "candidateCards.externalId",
          "candidateCards.extraData",
          "candidateCards.checkedAt",
          "candidateCards.dismissedValues",
          "candidateCards.submittedByUserId",
          "candidateCards.submissionNote",
          "users.name as submittedByName",
        ])
        .where("candidateCards.normName", Array.isArray(normName) ? "in" : "=", normName)
        .where(notIgnoredCard("candidateCards"))
        .where(notHiddenSource("candidateCards"))
        .where(notAPairedSideCard("candidateCards"))
        .orderBy("candidateCards.provider")
        .orderBy("candidateCards.shortCode")
        .execute();
      return rows;
    },

    providersForCandidateCards(ids: string[]): Promise<{ id: string; provider: string }[]> {
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidateCards")
        .select(["id", "provider"])
        .where("id", "in", ids)
        .execute();
    },

    providersForCandidatePrintings(ids: string[]): Promise<{ id: string; provider: string }[]> {
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      return db
        .selectFrom("candidatePrintings")
        .innerJoin("candidateCards", "candidateCards.id", "candidatePrintings.candidateCardId")
        .select(["candidatePrintings.id", "candidateCards.provider"])
        .where("candidatePrintings.id", "in", ids)
        .execute();
    },

    async candidateProvidersForNormName(normName: string): Promise<string[]> {
      if (normName === "") {
        return [];
      }
      const rows = await db
        .selectFrom("candidateCards")
        .select("provider")
        .distinct()
        .where("candidateCards.normName", "=", normName)
        .where(notIgnoredCard("candidateCards"))
        .where(notHiddenSource("candidateCards"))
        .execute();
      return rows.map((r) => r.provider);
    },

    async cardNameKeys(cardId: string): Promise<string[]> {
      const { rows } = await sql<{ normName: string; own: boolean }>`${cardNameKeysSql(
        sql.val(cardId),
      )}`.execute(db);
      const own = rows.find((row) => row.own)?.normName ?? "";
      return cardNameKeys(
        own,
        rows.filter((row) => !row.own),
      );
    },

    async candidateProvidersForCard(cardId: string): Promise<string[]> {
      const [byName, byPrinting] = await Promise.all([
        db
          .selectFrom("candidateCards")
          .select("candidateCards.provider")
          .distinct()
          .where(
            sql<boolean>`${sql.ref("candidateCards.normName")} in (select k.norm_name from (${cardNameKeysSql(sql.val(cardId))}) k)`,
          )
          .where(notIgnoredCard("candidateCards"))
          .where(notHiddenSource("candidateCards"))
          .execute(),
        db
          .selectFrom("candidatePrintings")
          .innerJoin("candidateCards", "candidateCards.id", "candidatePrintings.candidateCardId")
          .innerJoin("printingSidesOrdered as s", "s.printingId", "candidatePrintings.printingId")
          .select("candidateCards.provider")
          .distinct()
          .where("s.cardId", "=", cardId)
          .execute(),
      ]);
      return [...new Set([...byName, ...byPrinting].map((r) => r.provider))];
    },
  };
}

import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type { Kysely } from "kysely";
import { sql } from "kysely";

import type { Database } from "../../../db/tables.js";
import { isNewCardName, liveCardForNorm } from "../../../repositories/candidate-card-sql.js";
import {
  notAPairedSide,
  visibleCandidateCard,
  visibleCandidatePrinting,
} from "./candidate-cards-shared.js";
import type {
  CandidatePrintingComparison,
  CandidateCardComparison,
  ComparableCardValues,
  LivePrintingComparison,
} from "./candidate-comparison-sql.js";
import {
  candidateCardValues,
  candidatePrintingValues,
  candidateSideOfPrinting,
  liveCardValues,
  livePrintingValues,
} from "./candidate-comparison-sql.js";

export interface WorkspaceCardDifferenceRow {
  id: string;
  provider: string;
  createdAt: Date;
  cardSlug: string;
  cardName: string;
  candidate: CandidateCardComparison;
  live: ComparableCardValues;
}

export interface WorkspaceDraftRow {
  id: string;
  provider: string;
  normName: string;
  name: string;
  createdAt: Date;
}

export interface WorkspaceLinkedPrintingRow {
  id: string;
  candidateCardId: string;
  provider: string;
  createdAt: Date;
  printedTotal: number | null;
  printingId: string;
  faceId: string;
  side: 1 | 2;
  cardSlug: string;
  cardName: string;
  printingLabel: string;
  faceShortCode: string;
  candidate: CandidatePrintingComparison;
  live: LivePrintingComparison;
}

export interface WorkspaceNewPrintingRow {
  id: string;
  candidateCardId: string;
  provider: string;
  createdAt: Date;
  cardSlug: string;
  cardName: string;
  shortCode: string;
  finish: string | null;
  rarity: string | null;
  language: string | null;
  size: string | null;
  markerSlugs: string[];
}

export interface WorkspaceInactiveImageRow {
  faceImageId: string | null;
  imageFileId: string;
  faceId: string;
  createdAt: Date;
  cardSlug: string;
  cardName: string;
  shortCode: string;
  printingIds: string[];
  isBack: boolean;
  rehostFailed: boolean;
}

const reviewableProvider = sql<boolean>`(
  cc.provider <> ${USER_SUBMISSION_PROVIDER}
  or exists (
    select 1 from card_submissions cs
    where cs.candidate_card_id = cc.id and cs.status = 'pending'
  )
)`;

const cardForCandidate = liveCardForNorm(sql.ref("cc.norm_name"));

const newPrintingVisible = sql<boolean>`(
  cp.printing_id is null
  and ${notAPairedSide("cp")}
  and ${reviewableProvider}
  and ${visibleCandidatePrinting("cp", "cc")}
)`;

function forCandidate(column: string, candidateCardId?: string) {
  return candidateCardId === undefined ? sql`` : sql`and ${sql.ref(column)} = ${candidateCardId}`;
}

const printingsOfFace = sql`
  select fp.id, false as is_back from printings fp where fp.face1_id = f.id
  union all
  select bp.id, true as is_back from printings bp where bp.face2_id = f.id
`;

export function workspaceQueueRepo(db: Kysely<Database>) {
  return {
    async uncheckedCardDifferences(
      candidateCardId?: string,
    ): Promise<WorkspaceCardDifferenceRow[]> {
      const rows = await sql<WorkspaceCardDifferenceRow>`
        select
          cc.id,
          cc.provider,
          cc.created_at as "createdAt",
          live_card.slug as "cardSlug",
          live_card.name as "cardName",
          ${candidateCardValues} as candidate,
          ${liveCardValues} as live
        from candidate_cards cc
        join lateral (${cardForCandidate}) live_card on true
        join cards c on c.id = live_card.id
        join mv_card_aggregates mca on mca.card_id = c.id
        where cc.checked_at is null
          and ${reviewableProvider}
          and ${visibleCandidateCard("cc")}
          ${forCandidate("cc.id", candidateCardId)}
      `.execute(db);
      return rows.rows;
    },

    async newCardDrafts(): Promise<WorkspaceDraftRow[]> {
      const rows = await sql<WorkspaceDraftRow>`
        select cc.id, cc.provider, cc.norm_name as "normName", cc.name, cc.created_at as "createdAt"
        from candidate_cards cc
        where ${isNewCardName(sql.ref("cc.norm_name"))}
          and ${reviewableProvider}
          and ${visibleCandidateCard("cc")}
      `.execute(db);
      return rows.rows;
    },

    async uncheckedLinkedPrintings(
      candidateCardId?: string,
    ): Promise<WorkspaceLinkedPrintingRow[]> {
      // Keep the pending ids behind array(): as a join, the planner prices the live-side
      // subqueries for thousands of rows (hidden providers skew it) and JIT-compiles the query.
      const rows = await sql<WorkspaceLinkedPrintingRow>`
        select
          cp.id,
          cp.candidate_card_id as "candidateCardId",
          cc.provider,
          cp.created_at as "createdAt",
          s.printed_total as "printedTotal",
          pr.id as "printingId",
          p.id as "faceId",
          case when p.id = pr.face1_id then 1 else 2 end as side,
          fc.slug as "cardSlug",
          fc.name as "cardName",
          concat_ws(' ', f1.short_code, f1.finish, f1.language) as "printingLabel",
          p.short_code as "faceShortCode",
          ${candidatePrintingValues} as candidate,
          ${livePrintingValues} as live
        from candidate_printings cp
        join candidate_cards cc on cc.id = cp.candidate_card_id
        join printings pr on pr.id = cp.printing_id
        join faces f1 on f1.id = pr.face1_id
        ${candidateSideOfPrinting}
        join cards fc on fc.id = p.card_id
        join sets s on s.id = p.set_id
        where cp.id = any(array(
          select pending.id
          from candidate_printings pending
          join candidate_cards cc on cc.id = pending.candidate_card_id
          where pending.checked_at is null
            and pending.printing_id is not null
            and ${reviewableProvider}
            and ${visibleCandidatePrinting("pending", "cc")}
            ${forCandidate("pending.candidate_card_id", candidateCardId)}
        ))
      `.execute(db);
      return rows.rows;
    },

    async newCandidatePrintingCard(
      candidatePrintingId: string,
    ): Promise<{ provider: string; cardSlug: string } | undefined> {
      const rows = await sql<{ provider: string; cardSlug: string }>`
        select cc.provider, live_card.slug as "cardSlug"
        from candidate_printings cp
        join candidate_cards cc on cc.id = cp.candidate_card_id
        join lateral (${cardForCandidate}) live_card on true
        where cp.id = ${candidatePrintingId}
          and ${newPrintingVisible}
      `.execute(db);
      return rows.rows[0];
    },

    async newCandidatePrintings(candidateCardId?: string): Promise<WorkspaceNewPrintingRow[]> {
      const rows = await sql<WorkspaceNewPrintingRow>`
        select
          cp.id,
          cp.candidate_card_id as "candidateCardId",
          cc.provider,
          cp.created_at as "createdAt",
          live_card.slug as "cardSlug",
          live_card.name as "cardName",
          cp.short_code as "shortCode",
          cp.finish,
          cp.rarity,
          cp.language,
          cp.size,
          cp.marker_slugs as "markerSlugs"
        from candidate_printings cp
        join candidate_cards cc on cc.id = cp.candidate_card_id
        join lateral (${cardForCandidate}) live_card on true
        where ${newPrintingVisible}
          ${forCandidate("cp.candidate_card_id", candidateCardId)}
      `.execute(db);
      return rows.rows;
    },

    async inactiveFaceImages(): Promise<WorkspaceInactiveImageRow[]> {
      const rows = await sql<WorkspaceInactiveImageRow>`
        select
          fi.id as "faceImageId",
          fi.image_file_id as "imageFileId",
          f.id as "faceId",
          fi.created_at as "createdAt",
          c.slug as "cardSlug",
          c.name as "cardName",
          f.short_code as "shortCode",
          array_agg(pr.id order by pr.id) as "printingIds",
          coalesce(bool_and(pr.is_back), false) as "isBack",
          fi.is_activation_pending as "rehostFailed"
        from face_images fi
        join faces f on f.id = fi.face_id
        join cards c on c.id = f.card_id
        join lateral (${printingsOfFace}) pr on true
        where not fi.is_active
          and fi.reviewed_at is null
          and (
            not fi.is_activation_pending
            or exists (
              select 1 from image_rehost_failures rf where rf.image_file_id = fi.image_file_id
            )
          )
        group by fi.id, f.id, c.slug, c.name
        union all
        select
          null::uuid as "faceImageId",
          rf.image_file_id as "imageFileId",
          f.id as "faceId",
          rf.last_attempt_at as "createdAt",
          c.slug as "cardSlug",
          c.name as "cardName",
          f.short_code as "shortCode",
          array_agg(pr.id order by pr.id) as "printingIds",
          coalesce(bool_and(pr.is_back), false) as "isBack",
          true as "rehostFailed"
        from faces f
        join image_rehost_failures rf on rf.image_file_id = f.fallback_image_file_id
        join cards c on c.id = f.card_id
        join lateral (${printingsOfFace}) pr on true
        where not exists (select 1 from public_image_files pif where pif.id = rf.image_file_id)
        group by rf.image_file_id, rf.last_attempt_at, f.id, c.slug, c.name
      `.execute(db);
      return rows.rows;
    },
  };
}

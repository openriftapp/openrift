import type { PlayriftboundCatalogRow } from "@openrift/shared/contracts/admin/meta-catalog";
import type { PlayriftboundEventImportResult } from "@openrift/shared/contracts/meta-submissions";
import { playriftboundEventUrl } from "@openrift/shared/playriftbound-links";

import { isoOrNull } from "../../../lib/iso-date.js";
import type { PlayriftboundListRow } from "../repositories/playriftbound-events.js";

export function toPlayriftboundCatalogRow(row: PlayriftboundListRow): PlayriftboundCatalogRow {
  return {
    tournamentId: row.tournamentId,
    name: row.name,
    organizerName: row.organizerName,
    city: row.organizerCity,
    tournamentType: row.tournamentType,
    format: row.format,
    playerFormat: row.playerFormat,
    registeredCount: row.registeredCount,
    participantCapacity: row.participantCapacity,
    startAt: row.startAt.toISOString(),
    triage: row.triage,
    metaEventId: row.metaEventId,
    metaEventSlug: row.metaEventSlug,
    fetchedAt: isoOrNull(row.resultsFetchedAt),
    missingSince: isoOrNull(row.missingSince),
    nextCheckAt: isoOrNull(row.nextCheckAt),
    roundCount: row.roundCount,
    roundsPlayed: row.roundsPlayed,
    roundsFinalized: row.roundsFinalized,
    deckSubmissionPolicy: row.deckSubmissionPolicy,
    deckSubmissionDueAt: isoOrNull(row.deckSubmissionDueAt),
    stagedPlayerCount: row.stagedPlayerCount,
    stagedMatchCount: row.stagedMatchCount,
    heldBy: row.heldBy,
    sourceUrl: playriftboundEventUrl(row.tournamentId),
  };
}

interface PlayriftboundImportOutcomeInput {
  status: "known" | "imported" | "not_found" | "unavailable" | "busy" | "failed";
  row?: Pick<PlayriftboundListRow, "name" | "metaEventSlug">;
}

const IMPORT_OUTCOMES = {
  imported: "added",
  known: "known",
  not_found: "not_found",
  unavailable: "unavailable",
  failed: "unavailable",
  busy: "busy",
} as const;

export function toPlayriftboundImportResult(
  outcome: PlayriftboundImportOutcomeInput,
): PlayriftboundEventImportResult {
  return {
    outcome: IMPORT_OUTCOMES[outcome.status],
    eventName: outcome.row?.name ?? null,
    metaEventSlug: outcome.row?.metaEventSlug ?? null,
  };
}

import { chunk } from "@openrift/shared/collections";
import { playriftboundEventUrl } from "@openrift/shared/playriftbound-links";
import { errorMessage } from "@openrift/shared/strings";

import { recordCapped } from "../../../../lib/json-coerce.js";
import { META_NAME_MAX } from "../../../../lib/meta-name-limits.js";
import { PLAYRIFTBOUND_PROVIDER } from "../../../../lib/meta-providers.js";
import { longitudeLocalDay } from "../../lib/meta-local-day.js";
import { isTeamFormat, playriftboundFormat } from "../../lib/playriftbound-catalog.js";
import type { PlayriftboundListRow } from "../../repositories/playriftbound-events.js";
import { promoteNewEvent } from "../meta-promote.js";
import { clock } from "./deps.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import { recordSameStoreHolds, sameStoreLiveEvent } from "./same-store-guard.js";

export interface PlayriftboundAcceptSummary {
  considered: number;
  accepted: number;
  held: number;
  failed: number;
  errors: string[];
}

const SWEEP_PAGE = 1000;
function emptySummary(): PlayriftboundAcceptSummary {
  return { considered: 0, accepted: 0, held: 0, failed: 0, errors: [] };
}

export interface AcceptedPlayriftboundEvent {
  metaEventId: string;
  slug: string;
  created: boolean;
}

export async function acceptPlayriftboundEvent(
  deps: Pick<PlayriftboundSyncDeps, "repos" | "now">,
  row: PlayriftboundListRow,
): Promise<AcceptedPlayriftboundEvent> {
  const promoted = await promoteNewEvent(deps.repos, PLAYRIFTBOUND_PROVIDER, row.tournamentId, {
    name: row.name.slice(0, META_NAME_MAX),
    eventDate: longitudeLocalDay(row.startAt, row.organizerLongitude),
    format: playriftboundFormat(row.format),
    sourceUrl: playriftboundEventUrl(row.tournamentId),
  });
  await deps.repos.playriftboundEvents.setRecheck(row.tournamentId, {
    nextCheckAt: clock(deps),
    checkStage: 0,
    failingSince: null,
  });
  return promoted;
}

async function sweep(
  deps: PlayriftboundSyncDeps,
  threshold: number,
  tournamentIds: readonly string[],
): Promise<PlayriftboundAcceptSummary> {
  const summary = emptySummary();
  for (const page of chunk(tournamentIds, SWEEP_PAGE)) {
    const rows = await deps.repos.playriftboundEvents.unacceptedByKeys(page);
    summary.considered += rows.length;
    const holds = new Map<string, string>();
    for (const row of rows) {
      // The archive has one row per player; a 2v2 field would show as individual results.
      if (
        isTeamFormat(row.playerFormat) ||
        row.registeredCount === null ||
        row.registeredCount < threshold
      ) {
        continue;
      }
      const twin = await sameStoreLiveEvent(deps.repos, PLAYRIFTBOUND_PROVIDER, {
        name: row.name,
        eventDate: longitudeLocalDay(row.startAt, row.organizerLongitude),
        organizer: row.organizerName,
        storeId: row.storeId,
      });
      if (twin !== undefined) {
        summary.held++;
        holds.set(row.tournamentId, twin.id);
        continue;
      }
      try {
        await acceptPlayriftboundEvent(deps, row);
        summary.accepted++;
      } catch (error) {
        summary.failed++;
        recordCapped(summary.errors, [`Auto-accept "${row.name}": ${errorMessage(error)}`]);
      }
    }
    await recordSameStoreHolds(deps.repos, PLAYRIFTBOUND_PROVIDER, page, holds, summary.errors);
  }
  return summary;
}

/** Already-accepted or dismissed rows never reach here. */
export async function autoAcceptPlayriftboundEvents(
  deps: PlayriftboundSyncDeps,
  tournamentIds: readonly string[],
): Promise<PlayriftboundAcceptSummary> {
  if (tournamentIds.length === 0) {
    return emptySummary();
  }
  const settings = await deps.repos.uvsgamesEvents.settings();
  const threshold = settings.autoAcceptMinPlayers;
  if (threshold === null) {
    return emptySummary();
  }
  return await sweep(deps, threshold, tournamentIds);
}

/**
 * Runs the threshold over every row still awaiting triage, not just what a
 * crawl just wrote, so a threshold lowered today reaches events already listed.
 */
export async function autoAcceptPlayriftboundBacklog(
  deps: PlayriftboundSyncDeps,
): Promise<PlayriftboundAcceptSummary> {
  const settings = await deps.repos.uvsgamesEvents.settings();
  const threshold = settings.autoAcceptMinPlayers;
  if (threshold === null) {
    return emptySummary();
  }
  return await sweep(deps, threshold, await deps.repos.playriftboundEvents.newKeys());
}

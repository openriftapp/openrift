import { chunk } from "@openrift/shared/collections";
import { errorMessage } from "@openrift/shared/strings";
import { uvsgamesEventUrl } from "@openrift/shared/uvsgames-links";

import { badRequest } from "../../../../errors.js";
import { recordCapped } from "../../../../lib/json-coerce.js";
import { META_NAME_MAX } from "../../../../lib/meta-name-limits.js";
import { UVSGAMES_PROVIDER, UVSGAMES_STATUS_CANCELED } from "../../../../lib/meta-providers.js";
import type { MetaAutoAcceptRule, MetaAutoAcceptSettings } from "../../lib/meta-auto-accept.js";
import { autoAcceptRule } from "../../lib/meta-auto-accept.js";
import { lifecycleStatus } from "../../lib/meta-recheck-schedule.js";
import { mapSourceFormat, venueLocalDay } from "../../lib/uvsgames-catalog.js";
import type { UvsgamesListRow } from "../../repositories/uvsgames-events.js";
import { promoteNewEvent } from "../meta-promote.js";
import type { MetaSyncDeps } from "./deps.js";
import { clock } from "./deps.js";
import { recordSameStoreHolds, sameStoreLiveEvent } from "./same-store-guard.js";

export interface AcceptedCatalogEvent {
  metaEventId: string;
  slug: string;
  created: boolean;
}

export interface MetaAutoAcceptSummary {
  considered: number;
  accepted: number;
  held: number;
  failed: number;
  errors: string[];
}

const SWEEP_PAGE = 1000;

function emptySummary(): MetaAutoAcceptSummary {
  return { considered: 0, accepted: 0, held: 0, failed: 0, errors: [] };
}

/**
 * Recheck is armed at `now`, not the event's own schedule, so the next
 * processor pass reschedules it correctly either way.
 */
export async function acceptCatalogEvent(
  deps: Pick<MetaSyncDeps, "repos" | "now">,
  row: UvsgamesListRow,
  options?: { format?: string; formatMappings?: ReadonlyMap<string, string> },
): Promise<AcceptedCatalogEvent> {
  const mappings = options?.formatMappings ?? (await deps.repos.uvsgamesEvents.formatMappings());
  const format = options?.format ?? mapSourceFormat(mappings, row.eventFormat) ?? "";
  if (format === "") {
    throw badRequest(
      `No archive format matches what the source published for "${row.name}". Pick one to accept it.`,
    );
  }

  const promoted = await promoteNewEvent(deps.repos, UVSGAMES_PROVIDER, row.externalId, {
    name: row.name.slice(0, META_NAME_MAX),
    eventDate: venueLocalDay(row.startAt, row.timezone),
    format,
    sourceUrl: uvsgamesEventUrl(row.externalId),
  });

  await deps.repos.meta.setEventLifecycle(promoted.metaEventId, {
    status: lifecycleStatus({
      now: clock(deps),
      displayStatus: row.displayStatus,
      startAt: row.startAt,
    }),
    sourceCheckedAt: row.lastSeenAt,
  });
  const now = clock(deps);
  await deps.repos.uvsgamesEvents.setRecheck(row.externalId, {
    nextCheckAt: row.startAt.getTime() > now.getTime() ? row.startAt : now,
    checkStage: 0,
    failingSince: null,
  });
  return promoted;
}

interface AutoAcceptVocabulary {
  settings: MetaAutoAcceptSettings;
  watched: ReadonlyMap<string, string | null>;
  formatMappings: ReadonlyMap<string, string>;
}

async function loadVocabulary(deps: MetaSyncDeps): Promise<AutoAcceptVocabulary | null> {
  const settings = await deps.repos.uvsgamesEvents.settings();
  if (
    settings.autoAcceptMinPlayers === null &&
    !settings.autoAcceptNotable &&
    !settings.autoAcceptOfficial
  ) {
    return null;
  }
  const [watched, formatMappings] = await Promise.all([
    deps.repos.uvsgamesEvents.watchedTemplates(),
    deps.repos.uvsgamesEvents.formatMappings(),
  ]);
  return { settings, watched, formatMappings };
}

async function sweep(
  deps: MetaSyncDeps,
  vocabulary: AutoAcceptVocabulary,
  externalIds: readonly string[],
): Promise<MetaAutoAcceptSummary> {
  const summary = emptySummary();
  for (const page of chunk(externalIds, SWEEP_PAGE)) {
    const rows = await deps.repos.uvsgamesEvents.unacceptedByKeys(page);
    summary.considered += rows.length;
    const holds = new Map<string, string>();
    for (const row of rows) {
      if (row.displayStatus === UVSGAMES_STATUS_CANCELED) {
        continue;
      }
      const rule = autoAcceptRule(vocabulary.settings, {
        name: row.name,
        playerCount: row.playerCount,
        isOfficial:
          row.eventConfigurationTemplate !== null &&
          vocabulary.watched.has(row.eventConfigurationTemplate),
        formatMapped: mapSourceFormat(vocabulary.formatMappings, row.eventFormat) !== null,
      });
      if (rule === null) {
        continue;
      }
      const twin = await sameStoreLiveEvent(deps.repos, UVSGAMES_PROVIDER, {
        name: row.name,
        eventDate: venueLocalDay(row.startAt, row.timezone),
        organizer: row.storeName,
        storeId: row.openriftStoreId,
      });
      if (twin !== undefined) {
        summary.held++;
        holds.set(row.externalId, twin.id);
        continue;
      }
      const outcome = await tryAutoAccept(deps, row, rule, vocabulary.formatMappings);
      if (outcome === null) {
        summary.accepted++;
        continue;
      }
      summary.failed++;
      recordCapped(summary.errors, [outcome]);
    }
    await recordSameStoreHolds(deps.repos, UVSGAMES_PROVIDER, page, holds, summary.errors);
  }
  return summary;
}

/**
 * The repo read already excludes accepted and dismissed rows, so a dismissed
 * event stays dismissed however well it scores against the rules.
 */
export async function autoAcceptCatalogEvents(
  deps: MetaSyncDeps,
  externalIds: readonly string[],
): Promise<MetaAutoAcceptSummary> {
  if (externalIds.length === 0) {
    return emptySummary();
  }
  const vocabulary = await loadVocabulary(deps);
  if (vocabulary === null) {
    return emptySummary();
  }
  return await sweep(deps, vocabulary, externalIds);
}

/**
 * A crawl only judges the keys it wrote, and the hash gate skips unchanged
 * rows, so a rule turned on today never reaches events already in the list.
 */
export async function autoAcceptCatalogBacklog(deps: MetaSyncDeps): Promise<MetaAutoAcceptSummary> {
  const vocabulary = await loadVocabulary(deps);
  if (vocabulary === null) {
    return emptySummary();
  }
  return await sweep(deps, vocabulary, await deps.repos.uvsgamesEvents.newKeys());
}

async function tryAutoAccept(
  deps: MetaSyncDeps,
  row: UvsgamesListRow,
  rule: MetaAutoAcceptRule,
  formatMappings: ReadonlyMap<string, string>,
): Promise<string | null> {
  try {
    const result = await acceptCatalogEvent(deps, row, { formatMappings });
    deps.log.info(
      { externalId: row.externalId, rule, metaEventId: result.metaEventId },
      "Auto-accepted catalogue event",
    );
    return null;
  } catch (error) {
    // One row failing to accept must not stop the sweep over the rest of the page.
    return `Auto-accept "${row.name}" (${row.externalId}): ${errorMessage(error)}`;
  }
}

export async function withdrawCancelledCatalogEvents(deps: MetaSyncDeps): Promise<number> {
  const rows = await deps.repos.uvsgamesEvents.withdrawableCancelled();
  for (const row of rows) {
    await deps.repos.meta.deleteEvent(row.metaEventId);
    await deps.repos.metaOverlays.ignoreEvents(UVSGAMES_PROVIDER, [row.externalId]);
    deps.log.info(
      { externalId: row.externalId, metaEventId: row.metaEventId },
      "Withdrew cancelled catalogue event",
    );
  }
  return rows.length;
}

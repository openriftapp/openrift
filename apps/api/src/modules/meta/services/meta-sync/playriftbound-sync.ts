import { MINUTE_MS } from "@openrift/shared/format-date";
import { errorMessage } from "@openrift/shared/strings";
import { z } from "zod";

import { recordCapped } from "../../../../lib/json-coerce.js";
import { shiftDays } from "../../lib/meta-durations.js";
import { firstRevisit, lifecycleStatus, nextRecheck } from "../../lib/meta-recheck-schedule.js";
import type { PlayriftboundCell } from "../../lib/playriftbound-catalog.js";
import {
  cellOf,
  cellsBetween,
  playriftboundDisplayStatus,
  projectSearchResult,
  SEARCH_RADIUS_METERS,
} from "../../lib/playriftbound-catalog.js";
import type {
  PlayriftboundListRow,
  PlayriftboundRecheckRow,
  PlayriftboundUpsertInput,
} from "../../repositories/playriftbound-events.js";
import { createCrawlRun, DAILY_SYNC_TIME_BUDGET_MS } from "./crawl-run.js";
import { clock } from "./deps.js";
import { autoAcceptPlayriftboundEvents } from "./playriftbound-accept.js";
import {
  isRunStopping,
  PlayriftboundRefusedError,
  PlayriftboundUnavailableError,
} from "./playriftbound-client.js";
import { readOrganizerContacts } from "./playriftbound-contacts.js";
import type { PlayriftboundDeepFetchResult } from "./playriftbound-deep-fetch.js";
import {
  playriftboundDeepFetch,
  readPlayriftboundDeckSubmission,
  readPlayriftboundUpdatedAt,
} from "./playriftbound-deep-fetch.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import type { RecheckPassResult, VisitOutcome } from "./recheck-pass.js";
import {
  deferBlockedVisit,
  emptyRecheckPassResult,
  graceFailingVisit,
  runRecheckPass,
} from "./recheck-pass.js";
import type { MetaSyncResultBase } from "./result.js";
import { emptyMetaSyncResult, recordAutoAccept } from "./result.js";
import { createRunHeartbeat } from "./run-heartbeat.js";
import { RunDeadlineError } from "./source-http.js";
import type { SourceStop, SourceStopFields } from "./source-stop.js";
import { applySourceStop, cooldownUntil, noSourceStop } from "./source-stop.js";
import { isRecheckPassNoop, isSyncNoop } from "./sync-noop.js";

const SEARCH_QUERY = "CompeteTournamentSearch";

const SYNC_LOOKBACK_DAYS = 7;
/** The source lists about 100 days ahead. */
const SYNC_HORIZON_DAYS = 120;
const SWEEP_LOOKBACK_DAYS = 45;

const PAGE_SIZE = 100;
const MAX_PAGES_PER_CELL = 50;

const SYNC_REQUEST_BUDGET = 6000;
const DECK_POLICY_READS_PER_RUN = 200;

const SWEEP_SOUTH = -56;
const SWEEP_NORTH = 72;
const SWEEP_HEARTBEAT_CELLS = 50;

const MAX_FAILURES_IN_A_ROW = 5;

const RECHECK_BUDGET_MS = 5 * MINUTE_MS;

export interface PlayriftboundSyncResult extends MetaSyncResultBase, SourceStopFields {
  cells: number;
  cellsWithEvents: number;
  contactsRead: number;
}

function emptyResult(): PlayriftboundSyncResult {
  return {
    ...emptyMetaSyncResult(),
    cells: 0,
    cellsWithEvents: 0,
    contactsRead: 0,
    ...noSourceStop(),
  };
}

function recordStop(
  result: SourceStopFields & { errors: string[] },
  error: unknown,
  now: Date,
): void {
  const stop = error instanceof PlayriftboundUnavailableError ? "pause" : "block";
  recordCapped(result.errors, [applySourceStop(result, stop, now, error)]);
}

export function isPlayriftboundSyncNoop(result: PlayriftboundSyncResult): boolean {
  return isSyncNoop(result, [result.contactsRead]);
}

export interface PlayriftboundRecheckResult extends RecheckPassResult {
  fetched: number;
  players: number;
  matches: number;
  acceptedPlayers: number;
  pulledForward: number;
}

export interface PlayriftboundRecheckOptions {
  /** Wall-clock milliseconds. */
  budgetMs?: number;
  rearm?: boolean;
  runId?: string;
}

export function isPlayriftboundRecheckNoop(result: PlayriftboundRecheckResult): boolean {
  return isRecheckPassNoop(result);
}

const searchResponseSchema = z.object({
  competeTournamentSearch: z.object({
    edges: z.array(z.object({ node: z.unknown() })),
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullish() }),
  }),
});

interface SearchPage {
  nodes: unknown[];
  endCursor: string | null;
}

async function searchPage(
  deps: PlayriftboundSyncDeps,
  cell: PlayriftboundCell,
  from: Date,
  after: string | null,
): Promise<SearchPage> {
  const data = await deps.client.query<unknown>(SEARCH_QUERY, {
    sport: "rb",
    first: PAGE_SIZE,
    filter: {
      rb: {
        coords: { latitude: cell.latitude, longitude: cell.longitude },
        // Without it the source searches a much smaller default radius.
        distanceMeters: SEARCH_RADIUS_METERS,
        startDate: from.toISOString(),
      },
    },
    sortBy: { rb: "DATE" },
    ...(after === null ? {} : { after }),
  });
  const parsed = searchResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new PlayriftboundRefusedError(
      `${SEARCH_QUERY} answered in an unknown shape: ${z.prettifyError(parsed.error)}`,
      true,
    );
  }
  const { edges, pageInfo } = parsed.data.competeTournamentSearch;
  if (pageInfo.hasNextPage && typeof pageInfo.endCursor !== "string") {
    throw new PlayriftboundRefusedError(
      `${SEARCH_QUERY} reported a next page without a cursor`,
      true,
    );
  }
  return {
    nodes: edges.map((edge) => edge.node),
    endCursor: pageInfo.hasNextPage ? (pageInfo.endCursor ?? null) : null,
  };
}

interface CrawlState {
  seenAt: Date;
  touched: string[];
  seen: Set<string>;
  failuresInARow: number;
}

/**
 * There is no end date to search by, only a start, so pages are sorted by
 * date and the walk stops at the horizon.
 */
async function crawlCell(
  deps: PlayriftboundSyncDeps,
  result: PlayriftboundSyncResult,
  cell: PlayriftboundCell,
  from: Date,
  horizon: Date,
  state: CrawlState,
): Promise<boolean> {
  let after: string | null = null;
  let found = false;
  for (let page = 0; page < MAX_PAGES_PER_CELL; page++) {
    const body = await searchPage(deps, cell, from, after);
    result.rows += body.nodes.length;
    const events: PlayriftboundUpsertInput[] = [];
    const organizers = [];
    let pastHorizon = false;
    let projectedAny = false;
    for (const node of body.nodes) {
      const projected = projectSearchResult(node);
      if (projected === null) {
        continue;
      }
      projectedAny = true;
      found = true;
      if (projected.event.startAt.getTime() > horizon.getTime()) {
        pastHorizon = true;
        continue;
      }
      if (projected.organizer !== null) {
        organizers.push(projected.organizer);
      }
      // Neighbouring circles overlap, so most events arrive more than once.
      if (state.seen.has(projected.event.tournamentId)) {
        continue;
      }
      state.seen.add(projected.event.tournamentId);
      events.push(projected.event);
    }
    if (body.nodes.length > 0 && !projectedAny) {
      // A reshaped event would read as every row gone, so the run must not mark any missing.
      result.complete = false;
      recordCapped(result.errors, [
        `None of the ${body.nodes.length} events around ${cell.latitude.toFixed(2)}, ${cell.longitude.toFixed(2)} could be read.`,
      ]);
    }
    await deps.repos.playriftboundEvents.upsertOrganizers(organizers);
    const written = await deps.repos.playriftboundEvents.upsertBatch(events, state.seenAt);
    result.inserted += written.inserted.length;
    result.changed += written.changed.length;
    result.unchanged += written.unchanged.length;
    state.touched.push(...written.inserted, ...written.changed);
    if (pastHorizon || body.endCursor === null) {
      return found;
    }
    after = body.endCursor;
  }
  result.complete = false;
  recordCapped(result.errors, [
    `The search around ${cell.latitude.toFixed(2)}, ${cell.longitude.toFixed(2)} ran past ${MAX_PAGES_PER_CELL} pages, so part of it was not read.`,
  ]);
  return found;
}

/** `failed` means try the cell again later; `stop` means no other cell will fare better this run. */
type CellOutcome = "done" | "failed" | "stop";

/**
 * A block or a refused query stops the run and sets the source-wide cool-down.
 * Repeated other failures pause only this job.
 */
async function crawlCellContained(
  deps: PlayriftboundSyncDeps,
  result: PlayriftboundSyncResult,
  cell: PlayriftboundCell,
  from: Date,
  horizon: Date,
  state: CrawlState,
): Promise<CellOutcome> {
  try {
    if (await crawlCell(deps, result, cell, from, horizon, state)) {
      result.cellsWithEvents++;
    }
    state.failuresInARow = 0;
    return "done";
  } catch (error) {
    recordCapped(result.errors, [`Area ${cell.key}: ${errorMessage(error)}`]);
    const now = clock(deps);
    if (isRunStopping(error)) {
      deps.log.warn({ err: error }, "playriftbound refused the crawl");
      recordStop(result, error, now);
      return "stop";
    }
    state.failuresInARow++;
    if (state.failuresInARow >= MAX_FAILURES_IN_A_ROW) {
      recordCapped(result.errors, [
        applySourceStop(result, "pause", now, `${state.failuresInARow} areas in a row failed`),
      ]);
      return "stop";
    }
    return "failed";
  }
}

function cellsOfOrganizers(points: readonly { latitude: number; longitude: number }[]) {
  const cells = new Map<string, PlayriftboundCell>();
  for (const point of points) {
    const cell = cellOf(point.latitude, point.longitude);
    cells.set(cell.key, cell);
  }
  return [...cells.values()];
}

async function finish(
  deps: PlayriftboundSyncDeps,
  result: PlayriftboundSyncResult,
  touched: readonly string[],
): Promise<void> {
  recordAutoAccept(result, await autoAcceptPlayriftboundEvents(deps, [...new Set(touched)]));
  result.requests = deps.client.requests;
}

/**
 * Search results carry no deck policy, so each upcoming event's detail is read
 * once. The recheck refreshes it from the start onward.
 */
async function readUpcomingDeckPolicies(
  deps: PlayriftboundSyncDeps,
  result: PlayriftboundSyncResult,
  withinTime: () => boolean,
): Promise<void> {
  const now = clock(deps);
  const keys = await deps.repos.playriftboundEvents.upcomingWithoutDeckPolicy(
    now,
    DECK_POLICY_READS_PER_RUN,
  );
  for (const tournamentId of keys) {
    if (!withinTime() || deps.client.requests >= SYNC_REQUEST_BUDGET) {
      return;
    }
    try {
      if (!(await readPlayriftboundDeckSubmission(deps, tournamentId))) {
        recordCapped(result.errors, [`Event ${tournamentId}: the source returned no tournament.`]);
      }
    } catch (error) {
      if (error instanceof RunDeadlineError) {
        return;
      }
      recordCapped(result.errors, [`Event ${tournamentId} deck policy: ${errorMessage(error)}`]);
      if (isRunStopping(error)) {
        recordStop(result, error, clock(deps));
        return;
      }
    }
  }
}

/** Searches around every store already known; the discovery sweep finds new regions. */
export async function syncPlayriftboundCatalog(
  deps: PlayriftboundSyncDeps,
): Promise<PlayriftboundSyncResult> {
  const result = emptyResult();
  const now = clock(deps);
  const from = shiftDays(now, -SYNC_LOOKBACK_DAYS);
  const horizon = shiftDays(now, SYNC_HORIZON_DAYS);
  const state: CrawlState = { seenAt: now, touched: [], seen: new Set(), failuresInARow: 0 };
  const cells = cellsOfOrganizers(await deps.repos.playriftboundEvents.organizerCoordinates());
  if (cells.length === 0) {
    result.complete = false;
    result.errors.push("No stores are known yet. Run the discovery sweep first.");
    return result;
  }
  const budget = createCrawlRun({
    result,
    heartbeat: createRunHeartbeat(deps),
    requests: () => deps.client.requests,
    maxDurationMs: DAILY_SYNC_TIME_BUDGET_MS,
    now: () => clock(deps).getTime(),
  });
  let stopped = false;
  for (const cell of cells) {
    if (!budget.withinTime()) {
      break;
    }
    if (deps.client.requests >= SYNC_REQUEST_BUDGET) {
      result.complete = false;
      recordCapped(result.errors, [
        `Stopped at the ${SYNC_REQUEST_BUDGET}-request budget with ${cells.length - result.cells} areas left.`,
      ]);
      break;
    }
    const outcome = await crawlCellContained(deps, result, cell, from, horizon, state);
    result.cells++;
    if (outcome !== "done") {
      result.complete = false;
    }
    if (outcome === "stop") {
      stopped = true;
      break;
    }
  }
  // A gap in coverage looks identical to a row the source stopped listing, so
  // only a run that covered every area may mark a stored row missing.
  if (result.complete) {
    result.missing = await deps.repos.playriftboundEvents.markMissing({
      from,
      to: horizon,
      seenBefore: now,
      at: now,
    });
  }
  if (!stopped) {
    await readUpcomingDeckPolicies(deps, result, budget.withinTime);
  }
  await finish(deps, result, state.touched);
  if (!stopped && result.blockedUntil === null && result.pausedUntil === null) {
    const contacts = await readOrganizerContacts(
      deps,
      result.errors,
      () => !budget.outOfTime() && deps.client.requests < SYNC_REQUEST_BUDGET,
    );
    result.contactsRead = contacts.read;
    if (contacts.block !== null) {
      recordStop(result, contacts.block, clock(deps));
    }
    result.requests = deps.client.requests;
  }
  return result;
}

export interface PlayriftboundBackfillOptions {
  resumeFrom?: number;
}

/**
 * Searches every cell of the inhabited map, about 10,000 of them. It is the
 * only way a region with no known store is found.
 */
export async function backfillPlayriftbound(
  deps: PlayriftboundSyncDeps,
  runId?: string,
  options: PlayriftboundBackfillOptions = {},
): Promise<PlayriftboundSyncResult> {
  const result = emptyResult();
  const now = clock(deps);
  const from = shiftDays(now, -SWEEP_LOOKBACK_DAYS);
  const horizon = shiftDays(now, SYNC_HORIZON_DAYS);
  const state: CrawlState = { seenAt: now, touched: [], seen: new Set(), failuresInARow: 0 };
  const cells = cellsBetween(SWEEP_SOUTH, SWEEP_NORTH);
  const start = options.resumeFrom === undefined ? 0 : options.resumeFrom + 1;
  if (options.resumeFrom !== undefined) {
    result.resumedFrom = String(options.resumeFrom);
    result.coveredThrough = String(options.resumeFrom);
  }

  const run = createCrawlRun({
    result,
    heartbeat: createRunHeartbeat(deps, runId),
    requests: () => deps.client.requests,
  });
  const failed: number[] = [];
  let stopped = false;
  for (let index = start; index < cells.length; index++) {
    const outcome = await crawlCellContained(
      deps,
      result,
      cells[index] as PlayriftboundCell,
      from,
      horizon,
      state,
    );
    if (outcome === "stop") {
      failed.push(index);
      stopped = true;
      break;
    }
    if (outcome === "failed") {
      failed.push(index);
    }
    result.cells++;
    // A checkpoint past a failed cell would resume beyond it.
    const firstFailed = failed[0];
    if (firstFailed === undefined) {
      result.coveredThrough = String(index);
    } else {
      result.coveredThrough = firstFailed === 0 ? null : String(firstFailed - 1);
    }
    if ((index - start) % SWEEP_HEARTBEAT_CELLS === 0 && !(await run.checkpoint())) {
      stopped = true;
      break;
    }
  }

  const stillFailed: number[] = [];
  for (const index of failed) {
    const outcome = stopped
      ? "stop"
      : await crawlCellContained(
          deps,
          result,
          cells[index] as PlayriftboundCell,
          from,
          horizon,
          state,
        );
    if (outcome !== "done") {
      stillFailed.push(index);
    }
    if (outcome === "stop") {
      stopped = true;
    }
  }
  const firstStillFailed = stillFailed[0];
  if (firstStillFailed !== undefined) {
    result.coveredThrough = firstStillFailed === 0 ? null : String(firstStillFailed - 1);
  } else if (!stopped && start < cells.length) {
    // A finished pass leaves nothing to continue, even when a cell overflowed.
    result.coveredThrough = result.complete ? String(cells.length - 1) : null;
  }
  result.complete &&= !stopped && stillFailed.length === 0;
  await finish(deps, result, state.touched);
  return result;
}

function grace(
  deps: PlayriftboundSyncDeps,
  row: PlayriftboundRecheckRow,
  now: Date,
  result: PlayriftboundRecheckResult,
): Promise<void> {
  return graceFailingVisit(row, row.tournamentId, now, result, (schedule) =>
    deps.repos.playriftboundEvents.setRecheck(row.tournamentId, schedule),
  );
}

/**
 * The poller answers with the event's last-changed instant, so the full detail
 * is fetched only when something moved since the mirror's copy.
 */
async function visitPlayriftboundEvent(
  deps: PlayriftboundSyncDeps,
  row: PlayriftboundRecheckRow,
  now: Date,
  result: PlayriftboundRecheckResult,
): Promise<VisitOutcome> {
  if (row.startAt.getTime() > now.getTime()) {
    await deps.repos.playriftboundEvents.setRecheck(row.tournamentId, {
      nextCheckAt: row.startAt,
      checkStage: 0,
      failingSince: null,
    });
    result.processed++;
    return "ok";
  }

  const updatedAt = await readPlayriftboundUpdatedAt(deps, row.tournamentId);
  const changed =
    row.resultsFetchedAt === null ||
    updatedAt === null ||
    row.sourceUpdatedAt === null ||
    updatedAt.getTime() !== row.sourceUpdatedAt.getTime();

  let facts = {
    structure: row.structure,
    roundCount: row.roundCount,
    roundsPlayed: row.roundsPlayed ?? 0,
    roundsFinalized: row.roundsFinalized ?? 0,
    sourceUpdatedAt: row.sourceUpdatedAt,
  };
  let fetched = row.resultsFetchedAt !== null;
  let gone = false;
  const fetchOnce = async (): Promise<boolean> => {
    const deep = await playriftboundDeepFetch(deps, row.tournamentId, row.startAt);
    tally(result, deep);
    gone = deep.gone;
    if (!deep.complete || deep.facts === null) {
      return false;
    }
    facts = deep.facts;
    fetched = true;
    return true;
  };

  const displayFor = () => playriftboundDisplayStatus(facts, row.startAt, now);
  const decide = () =>
    nextRecheck({
      now,
      checkStage: row.checkStage,
      displayStatus: displayFor(),
      startAt: row.startAt,
      decklistStatus: null,
      fetched,
      decksComplete: true,
      playersPending: false,
      newRounds: false,
      watched: false,
      important: row.important,
    });

  let ok = !changed || (await fetchOnce());
  // Stage 0 on a finished event wants the final sheet; a fetch this visit already is one.
  if (ok && !changed && decide().deepFetch) {
    ok = await fetchOnce();
  }
  // An event the poller still answers for is not gone, whatever the detail read says.
  if (gone && updatedAt === null) {
    await deps.repos.playriftboundEvents.setRecheck(row.tournamentId, {
      nextCheckAt: null,
      checkStage: row.checkStage,
    });
    result.dropped++;
    result.processed++;
    return "ok";
  }
  if (!ok) {
    await grace(deps, row, now, result);
    return gone ? "answered" : "failed";
  }

  const displayStatus = displayFor();
  const decision = decide();
  if (row.metaEventId !== null) {
    await deps.repos.meta.setEventLifecycle(row.metaEventId, {
      status: lifecycleStatus({ now, displayStatus, startAt: row.startAt }),
      sourceCheckedAt: now,
    });
  }
  await deps.repos.playriftboundEvents.setRecheck(row.tournamentId, {
    nextCheckAt: decision.nextCheckAt,
    checkStage: decision.checkStage,
    failingSince: null,
  });
  result.processed++;
  return "ok";
}

function tally(result: PlayriftboundRecheckResult, deep: PlayriftboundDeepFetchResult): void {
  result.fetched++;
  result.players += deep.players;
  result.matches += deep.matches;
  result.acceptedPlayers += deep.acceptedPlayers;
  recordCapped(result.errors, deep.errors);
}

function stopOf(error: unknown): SourceStop | null {
  if (!isRunStopping(error)) {
    return null;
  }
  return error instanceof PlayriftboundUnavailableError ? "pause" : "block";
}

export async function processPlayriftboundRechecks(
  deps: PlayriftboundSyncDeps,
  options: PlayriftboundRecheckOptions = {},
): Promise<PlayriftboundRecheckResult> {
  const { budgetMs = RECHECK_BUDGET_MS } = options;
  const now = clock(deps);
  const result: PlayriftboundRecheckResult = {
    ...emptyRecheckPassResult(),
    fetched: 0,
    players: 0,
    matches: 0,
    acceptedPlayers: 0,
    pulledForward: 0,
  };

  if (options.rearm === true) {
    result.pulledForward = await deps.repos.playriftboundEvents.rearmRunningEvents(now);
  }

  return await runRecheckPass({
    result,
    heartbeat: createRunHeartbeat(deps, options.runId),
    log: deps.log,
    now: () => clock(deps),
    budgetMs,
    requests: () => deps.client.requests,
    due: (at, limit) => deps.repos.playriftboundEvents.dueForRecheck(at, limit),
    keyOf: (row) => row.tournamentId,
    visit: (row, at) => visitPlayriftboundEvent(deps, row, at, result),
    grace: (row, at) => grace(deps, row, at, result),
    drop: (row) =>
      deps.repos.playriftboundEvents.setRecheck(row.tournamentId, {
        nextCheckAt: null,
        checkStage: row.checkStage,
      }),
    stopOf,
    deferOnStop: deferBlockedVisit((row, schedule) =>
      deps.repos.playriftboundEvents.setRecheck(row.tournamentId, schedule),
    ),
  });
}

export async function fetchPlayriftboundEvent(
  deps: PlayriftboundSyncDeps,
  row: PlayriftboundListRow,
): Promise<PlayriftboundDeepFetchResult & { blockedUntil: string | null }> {
  const now = clock(deps);
  let result: PlayriftboundDeepFetchResult;
  try {
    result = await playriftboundDeepFetch(deps, row.tournamentId, row.startAt);
  } catch (error) {
    if (!isRunStopping(error) || !(error instanceof Error)) {
      throw error;
    }
    return {
      tournamentId: row.tournamentId,
      requests: deps.client.requests,
      players: 0,
      matches: 0,
      acceptedPlayers: 0,
      skippedPlayers: 0,
      facts: null,
      complete: false,
      gone: false,
      errors: [error.message],
      blockedUntil: error instanceof PlayriftboundUnavailableError ? null : cooldownUntil(now),
    };
  }
  if (
    result.complete &&
    result.facts !== null &&
    playriftboundDisplayStatus(result.facts, row.startAt, now) === "complete" &&
    row.nextCheckAt !== null &&
    row.checkStage === 0
  ) {
    await deps.repos.playriftboundEvents.setRecheck(row.tournamentId, firstRevisit(now));
  }
  if (result.complete) {
    await deps.repos.playriftboundEvents.clearFailing(row.tournamentId);
  }
  return { ...result, blockedUntil: null };
}

import type { JobTrigger } from "@openrift/shared/contracts/admin/job-runs";
import { META_SOURCE_JOB_KINDS } from "@openrift/shared/job-run-kinds";

import { record, text } from "../../../../lib/json-coerce.js";
import { runJobOutcome } from "../../../system/services/run-job.js";
import { projectTournamentListing } from "../../lib/playriftbound-catalog.js";
import type { PlayriftboundListRow } from "../../repositories/playriftbound-events.js";
import { clock } from "./deps.js";
import { withRequestDeadline } from "./paced-http.js";
import { autoAcceptPlayriftboundEvents } from "./playriftbound-accept.js";
import {
  isRunStopping,
  PlayriftboundBlockedError,
  PlayriftboundRefusedError,
} from "./playriftbound-client.js";
import { readPlayriftboundDetail } from "./playriftbound-deep-fetch.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import { fetchPlayriftboundEvent } from "./playriftbound-sync.js";
import { RunDeadlineError } from "./source-http.js";
import { cooldownUntil, metaJobSkipReason } from "./source-stop.js";

const ORGANIZER_QUERY = "OrganizerSummary";
const IMPORT_JOB_KIND = META_SOURCE_JOB_KINDS.playriftbound.eventFetch;
/** ms; the proxy in front of /api/ gives up after 60 s. */
const IMPORT_BUDGET_MS = 45_000;

export type PlayriftboundImportResult =
  | {
      status: "imported";
      row: PlayriftboundListRow;
      blockedUntil: string | null;
      errors: string[];
    }
  | { status: "not_found" }
  | { status: "unavailable"; blockedUntil: string | null; errors: string[] };

export type PlayriftboundImportOutcome =
  | PlayriftboundImportResult
  | { status: "known"; row: PlayriftboundListRow; errors: string[] }
  | { status: "busy" }
  | { status: "failed"; errors: string[] };

async function unlessRefused<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof PlayriftboundRefusedError && !error.stopsRun) {
      return null;
    }
    throw error;
  }
}

async function readOrganizerName(
  deps: PlayriftboundSyncDeps,
  organizerId: string,
): Promise<string | null> {
  const data = await unlessRefused(() =>
    deps.client.query<unknown>(ORGANIZER_QUERY, { id: organizerId }),
  );
  return text(record(record(data)?.organizerSummary)?.name);
}

/** An organizer stored with coordinates becomes a crawl area, so only admin imports locate one. */
export async function importPlayriftboundEvent(
  deps: PlayriftboundSyncDeps,
  tournamentId: string,
  options: { locateOrganizer: boolean },
): Promise<PlayriftboundImportResult> {
  try {
    const detail = await unlessRefused(() => readPlayriftboundDetail(deps, tournamentId));
    const organizerId = text(record(detail?.raw)?.organizerId);
    const listing =
      detail?.raw === undefined
        ? null
        : projectTournamentListing(
            detail.raw,
            organizerId === null ? null : await readOrganizerName(deps, organizerId),
          );
    if (listing === null) {
      return { status: "not_found" };
    }
    const { organizer } = listing;
    await deps.repos.playriftboundEvents.upsertOrganizers(
      organizer === null
        ? []
        : [options.locateOrganizer ? organizer : { ...organizer, latitude: null, longitude: null }],
    );
    await deps.repos.playriftboundEvents.upsertBatch(
      [{ ...listing.event, isListed: listing.isListed }],
      clock(deps),
    );
    const accepted = await autoAcceptPlayriftboundEvents(deps, [tournamentId]);
    let row = await deps.repos.playriftboundEvents.byKey(tournamentId);
    if (row === undefined) {
      throw new Error(`Event ${tournamentId} was not stored.`);
    }
    const errors = [...accepted.errors];
    let blockedUntil: string | null = null;
    if (row.metaEventId !== null) {
      try {
        const fetched = await fetchPlayriftboundEvent(deps, row);
        errors.push(...fetched.errors);
        blockedUntil = fetched.blockedUntil;
      } catch (error) {
        if (!(error instanceof RunDeadlineError)) {
          throw error;
        }
        errors.push(error.message);
      }
      row = (await deps.repos.playriftboundEvents.byKey(tournamentId)) ?? row;
    }
    return { status: "imported", row, blockedUntil, errors };
  } catch (error) {
    if (!(error instanceof RunDeadlineError) && !isRunStopping(error)) {
      throw error;
    }
    return {
      status: "unavailable",
      blockedUntil: error instanceof PlayriftboundBlockedError ? cooldownUntil(clock(deps)) : null,
      errors: [(error as Error).message],
    };
  }
}

export async function runPlayriftboundImport(
  deps: PlayriftboundSyncDeps,
  tournamentId: string,
  trigger: JobTrigger,
): Promise<PlayriftboundImportOutcome> {
  const known = await deps.repos.playriftboundEvents.byKey(tournamentId);
  if (known !== undefined && (known.isListed || known.metaEventId !== null)) {
    return { status: "known", row: known, errors: [] };
  }
  const skip = await metaJobSkipReason(deps.repos.jobRuns, IMPORT_JOB_KIND, clock(deps));
  if (skip !== null) {
    return { status: "unavailable", blockedUntil: null, errors: [skip] };
  }
  const outcome = await runJobOutcome(
    { repos: deps.repos, log: deps.log },
    IMPORT_JOB_KIND,
    trigger,
    () => {
      const now = () => clock(deps).getTime();
      return withRequestDeadline({ at: now() + IMPORT_BUDGET_MS, now }, () =>
        importPlayriftboundEvent(deps, tournamentId, { locateOrganizer: trigger !== "api" }),
      );
    },
    {
      summarize: (result) => ({
        tournamentId,
        status: result.status,
        blockedUntil: "blockedUntil" in result ? result.blockedUntil : null,
        errors: "errors" in result ? result.errors : [],
      }),
    },
  );
  if (outcome.status === "already_running") {
    return { status: "busy" };
  }
  if (outcome.status === "failed") {
    return { status: "failed", errors: [outcome.message] };
  }
  return outcome.result;
}

import { createLogger } from "@openrift/shared/logger";
import { describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../../deps.js";
import type { UvsgamesRecheckRow } from "../../repositories/uvsgames-events.js";
import { refreshRecentListing } from "./catalog-sync.js";
import { deepFetchEvent } from "./deep-fetch.js";
import type { MetaSyncDeps } from "./deps.js";
import { fetchEventNow, isRecheckNoop, processRechecks } from "./recheck.js";
import { SourceBlockedError, SourceThrottledError } from "./source-http.js";
import type { UvsClient } from "./uvsgames-client.js";
import { UvsHttpError } from "./uvsgames-client.js";

vi.mock("./deep-fetch.js", () => ({
  deepFetchEvent: vi.fn(() =>
    Promise.resolve({
      externalId: "4821",
      requests: 0,
      players: 0,
      decks: 0,
      dropped: 0,
      acceptedPlayers: 0,
      skippedPlayers: 0,
      errors: [],
    }),
  ),
}));

vi.mock("./catalog-sync.js", () => ({
  refreshRecentListing: vi.fn(() =>
    Promise.resolve({ rows: 0, autoAccepted: 0, pulledForward: 0, errors: [] }),
  ),
}));

const NOW = new Date("2026-08-20T12:00:00Z");
const HOUR_MS = 60 * 60 * 1000;
const FETCHED_AT = new Date("2026-08-19T18:00:00Z");

function dueRow(overrides: Partial<UvsgamesRecheckRow> = {}): UvsgamesRecheckRow {
  return {
    externalId: "4821",
    failingSince: null,
    name: "MTC Regional",
    startAt: new Date("2026-08-25T09:00:00Z"),
    endAtEstimate: null,
    displayStatus: "upcoming",
    decklistStatus: null,
    playerCount: 64,
    eventType: "LOCALS",
    eventFormat: "CONSTRUCTED",
    storeId: null,
    storeName: null,
    storeDisplayName: null,
    storeCountry: null,
    openriftStoreId: null,
    location: null,
    timezone: "UTC",
    eventConfigurationTemplate: null,
    contentHash: "hash",
    resultsFetchedAt: null,
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    missingSince: null,
    missingProbe: null,
    nextCheckAt: NOW,
    checkStage: 0,
    triage: "accepted",
    metaEventId: "live-1",
    metaEventSlug: "mtc-regional",
    important: true,
    ...overrides,
  };
}

interface RecheckWrite {
  externalId: string;
  nextCheckAt: Date | null;
  checkStage: number;
  failingSince?: Date | null;
}

interface LifecycleWrite {
  metaEventId: string;
  status: string;
  sourceCheckedAt: Date | null;
}

function fakeDeps(options: {
  due: UvsgamesRecheckRow[];
  byKey?: UvsgamesRecheckRow;
  detail: (externalId: string) => unknown;
  mirroredStandings?: Record<string, unknown>[];
  outstandingDecks?: string[];
  livePlayers?: Record<string, unknown>[];
  source?: { metaEventId: string };
  stored?: Record<string, unknown>;
  watchedTemplates?: string[];
  heldRounds?: string[];
}): {
  deps: MetaSyncDeps;
  writes: RecheckWrite[];
  lifecycles: LifecycleWrite[];
  progress: unknown[];
  cleared: string[];
} {
  const writes: RecheckWrite[] = [];
  const cleared: string[] = [];

  const client: UvsClient = {
    get: <T>(path: string) => {
      const externalId = path.split("/").at(-2) ?? "";
      const body = options.detail(externalId);
      return body instanceof Error ? Promise.reject(body) : Promise.resolve(body as T);
    },
    page: () => Promise.reject(new Error("the recheck reads details, not pages")),
    requests: 0,
  };

  const uvsgamesEvents = {
    dueForRecheck: (_now: Date, limit: number) =>
      Promise.resolve(
        options.due
          .filter((row) => !writes.some((write) => write.externalId === row.externalId))
          .slice(0, limit),
      ),
    byKey: () => Promise.resolve(options.byKey),
    watchedTemplates: () =>
      Promise.resolve(
        new Map<string, string | null>((options.watchedTemplates ?? []).map((id) => [id, null])),
      ),
    upsertBatch: () => Promise.resolve({ inserted: [], changed: [], unchanged: [] }),
    setRecheck: (externalId: string, values: Omit<RecheckWrite, "externalId">) => {
      writes.push({ externalId, ...values });
      return Promise.resolve();
    },
    clearFailing: (externalId: string) => {
      cleared.push(externalId);
      return Promise.resolve();
    },
    formatMappings: () => Promise.resolve(new Map<string, string>()),
  };

  const uvsgamesResults = {
    standings: () => Promise.resolve(options.mirroredStandings ?? []),
    deckCoverage: () => Promise.resolve({ outstanding: options.outstandingDecks ?? [], held: 0 }),
    heldRoundIds: () => Promise.resolve(options.heldRounds ?? []),
  };

  const lifecycles: LifecycleWrite[] = [];
  const meta = {
    sourceByKey: () => Promise.resolve(options.source ?? { metaEventId: "live-1" }),
    rawStandingsForEvent: () => Promise.resolve(options.livePlayers ?? []),
    setEventLifecycle: (metaEventId: string, values: Omit<LifecycleWrite, "metaEventId">) => {
      lifecycles.push({ metaEventId, ...values });
      return Promise.resolve();
    },
  };

  const progress: unknown[] = [];
  const stored: Record<string, unknown> = { ...options.stored };
  const jobRuns = {
    getResult: () => Promise.resolve(stored),
    mergeResult: (_runId: string, patch: object) => {
      const cancelled = stored.cancelRequested === true;
      Object.assign(stored, patch, cancelled ? { cancelRequested: true } : {});
      progress.push(structuredClone(stored));
      return Promise.resolve();
    },
  };

  const deps: MetaSyncDeps = {
    repos: { uvsgamesEvents, uvsgamesResults, meta, jobRuns } as unknown as Repos,
    transact: (() => Promise.reject(new Error("no writes here"))) as unknown as Transact,
    client,
    log: createLogger("test"),
    now: () => NOW,
  };
  return { deps, writes, lifecycles, progress, cleared };
}

function detailRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 4821,
    name: "MTC Regional",
    start_datetime: "2026-08-25T09:00:00Z",
    display_status: "upcoming",
    event_format: "CONSTRUCTED",
    ...overrides,
  };
}

describe("processRechecks", () => {
  it("waits for the start time of an event that has not begun, without fetching", async () => {
    const { deps, writes } = fakeDeps({ due: [dueRow()], detail: () => detailRow() });

    const result = await processRechecks(deps);

    expect(result).toMatchObject({ due: 1, processed: 1, fetched: 0 });
    expect(writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date("2026-08-25T09:00:00Z"),
        checkStage: 0,
        failingSince: null,
      },
    ]);
  });

  it("pauses the job on a throttle and leaves the event due", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow()],
      detail: () => new SourceThrottledError("/api/v2/events/1/"),
    });

    const result = await processRechecks(deps);

    expect(result.pausedUntil).toBe(new Date(NOW.getTime() + 30 * 60 * 1000).toISOString());
    expect(result.blocked).toBe(false);
    expect(writes).toEqual([]);
  });

  it("stops rechecking events the source deleted, without pausing the job", async () => {
    const due = Array.from({ length: 6 }, (_, index) => dueRow({ externalId: String(index + 1) }));
    const { deps, writes } = fakeDeps({
      due,
      detail: (externalId) => new UvsHttpError(404, `/api/v2/events/${externalId}/`, "Not found"),
    });

    const result = await processRechecks(deps);

    expect(result.backedOff).toBe(false);
    expect(result.dropped).toBe(6);
    expect(writes.every((write) => write.nextCheckAt === null)).toBe(true);
  });

  it("pauses the job after five unreadable events in a row", async () => {
    const due = Array.from({ length: 7 }, (_, index) => dueRow({ externalId: String(index + 1) }));
    const { deps } = fakeDeps({ due, detail: () => new Error("HTTP 502") });

    const result = await processRechecks(deps);

    expect(result.due).toBe(5);
    expect(result.backedOff).toBe(true);
    expect(result.pausedUntil).toBe(new Date(NOW.getTime() + 30 * 60 * 1000).toISOString());
  });

  it("polls hourly once the event is under way", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow({ displayStatus: "inProgress" })],
      detail: () =>
        detailRow({ display_status: "inProgress", start_datetime: "2026-08-20T09:00:00Z" }),
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(0);
    expect(writes[0]!.nextCheckAt?.getTime()).toBe(NOW.getTime() + HOUR_MS);
  });

  it("parks a running local event until the listing pulls it forward", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow({ displayStatus: "inProgress", important: false })],
      detail: () =>
        detailRow({ display_status: "inProgress", start_datetime: "2026-08-20T09:00:00Z" }),
    });

    await processRechecks(deps);

    expect(writes[0]!.nextCheckAt).toEqual(new Date("2026-08-23T09:00:00Z"));
  });

  it("polls a watched template every ten minutes while its event runs", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow({ displayStatus: "inProgress", eventConfigurationTemplate: "tpl-live" })],
      detail: () =>
        detailRow({
          display_status: "inProgress",
          start_datetime: "2026-08-20T09:00:00Z",
          event_configuration_template: "tpl-live",
        }),
      watchedTemplates: ["tpl-live"],
    });

    await processRechecks(deps);

    expect(writes[0]!.nextCheckAt?.getTime()).toBe(NOW.getTime() + 10 * 60 * 1000);
  });

  it("fetches a running event when the source has finished a round the mirror lacks", async () => {
    const { deps, lifecycles } = fakeDeps({
      due: [dueRow({ displayStatus: "inProgress" })],
      detail: () =>
        detailRow({
          display_status: "inProgress",
          start_datetime: "2026-08-20T09:00:00Z",
          tournament_phases: [{ rounds: [{ id: 901, status: "complete", round_number: 1 }] }],
        }),
      heldRounds: [],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(1);
    expect(lifecycles).toEqual([
      { metaEventId: "live-1", status: "in_progress", sourceCheckedAt: NOW },
    ]);
  });

  it("leaves a running event alone while every finished round is already held", async () => {
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "inProgress" })],
      detail: () =>
        detailRow({
          display_status: "inProgress",
          start_datetime: "2026-08-20T09:00:00Z",
          tournament_phases: [{ rounds: [{ id: 901, status: "complete", round_number: 1 }] }],
        }),
      heldRounds: ["901"],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(0);
  });

  it("gives a failing source an hour's grace without advancing the ladder", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow({ checkStage: 3 })],
      detail: () => new Error("HTTP 503"),
    });

    const result = await processRechecks(deps);

    expect(result.processed).toBe(0);
    expect(result.errors[0]).toContain("HTTP 503");
    expect(writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + HOUR_MS),
        checkStage: 3,
        failingSince: NOW,
      },
    ]);
  });

  it("keeps the day a failure streak began on its next failed visit", async () => {
    const failingSince = new Date(NOW.getTime() - 13 * 24 * HOUR_MS);
    const { deps, writes } = fakeDeps({
      due: [dueRow({ checkStage: 3, failingSince })],
      detail: () => new Error("HTTP 503"),
    });

    const result = await processRechecks(deps);

    expect(writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + HOUR_MS),
        checkStage: 3,
        failingSince,
      },
    ]);
    expect(result.dropped).toBe(0);
  });

  it("drops an event whose visits have failed for two weeks", async () => {
    const failingSince = new Date(NOW.getTime() - 15 * 24 * HOUR_MS);
    const { deps, writes } = fakeDeps({
      due: [dueRow({ checkStage: 3, failingSince })],
      detail: () => new Error("HTTP 503"),
    });

    const result = await processRechecks(deps);

    expect(writes).toEqual([
      { externalId: "4821", nextCheckAt: null, checkStage: 3, failingSince: null },
    ]);
    expect(result.dropped).toBe(1);
    expect(result.errors).toContain(
      "Event 4821 has failed for two weeks and is no longer rechecked.",
    );
  });

  it("treats a detail row it cannot read the same way", async () => {
    const { deps, writes } = fakeDeps({ due: [dueRow()], detail: () => ({ nonsense: true }) });

    const result = await processRechecks(deps);

    expect(result.processed).toBe(0);
    expect(result.errors[0]).toContain("no readable projection");
    expect(writes[0]!.nextCheckAt?.getTime()).toBe(NOW.getTime() + HOUR_MS);
  });

  it("pulls results again while the live rows lag the mirror", async () => {
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2, resultsFetchedAt: FETCHED_AT })],
      detail: () =>
        detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" }),
      mirroredStandings: [{ registrationId: "reg-1" }, { registrationId: "reg-2" }],
      livePlayers: [{ id: "row-1" }],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(1);
    expect(vi.mocked(deepFetchEvent)).toHaveBeenCalled();
  });

  it("does not refetch an event whose live rows already match its mirror", async () => {
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2, resultsFetchedAt: FETCHED_AT })],
      detail: () =>
        detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" }),
      mirroredStandings: [{ registrationId: "reg-1" }],
      livePlayers: [{ id: "row-1" }],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(0);
  });

  it("stops revisiting a completed event whose field was empty, once it has been fetched", async () => {
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2, resultsFetchedAt: FETCHED_AT })],
      detail: () =>
        detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" }),
      mirroredStandings: [],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(0);
  });

  it("pulls the results of a completed event nothing has fetched yet", async () => {
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2 })],
      detail: () =>
        detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" }),
      mirroredStandings: [],
    });

    const result = await processRechecks(deps);

    expect(result.fetched).toBe(1);
  });

  it("resumes a visit cut short with progress within a minute from ladder stage 0, then runs the ladder again", async () => {
    const fetch = vi.mocked(deepFetchEvent);
    const complete = () =>
      detailRow({
        display_status: "complete",
        start_datetime: "2026-08-19T09:00:00Z",
        decklist_status: "PUBLISHED",
        tournament_phases: [{ rounds: [{ id: 901, status: "complete", round_number: 1 }] }],
      });
    const row = dueRow({
      displayStatus: "complete",
      decklistStatus: "PUBLISHED",
      checkStage: 2,
      resultsFetchedAt: null,
    });
    fetch.mockClear();
    fetch.mockResolvedValueOnce({
      externalId: "4821",
      requests: 0,
      players: 0,
      decks: 1,
      dropped: 0,
      stagedMatches: 0,
      liveMatches: 0,
      phases: 0,
      acceptedPlayers: 0,
      skippedPlayers: 0,
      cutShort: true,
      progressed: true,
      errors: [],
    });
    const first = fakeDeps({
      due: [row],
      detail: complete,
      heldRounds: [],
      outstandingDecks: ["d-1"],
    });

    await processRechecks(first.deps);

    expect(first.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 60_000),
        checkStage: 0,
        failingSince: null,
      },
    ]);

    const resumed = { ...row, ...first.writes[0] };
    const second = fakeDeps({ due: [resumed], detail: complete, heldRounds: [] });

    await processRechecks(second.deps);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(second.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 24 * HOUR_MS),
        checkStage: 1,
        failingSince: null,
      },
    ]);
  });

  it("leaves a completed event with an unstaged zero-match round on its ladder, without fetching", async () => {
    const fetch = vi.mocked(deepFetchEvent);
    fetch.mockClear();
    const { deps, writes } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2, resultsFetchedAt: FETCHED_AT })],
      detail: () =>
        detailRow({
          display_status: "complete",
          start_datetime: "2026-08-19T09:00:00Z",
          tournament_phases: [{ rounds: [{ id: 901, status: "complete", round_number: 1 }] }],
        }),
      heldRounds: [],
    });

    await processRechecks(deps);

    expect(fetch).not.toHaveBeenCalled();
    expect(writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 7 * 24 * HOUR_MS),
        checkStage: 3,
        failingSince: null,
      },
    ]);
  });

  it("keeps the ladder stage after a cut that made no progress, so the next visit still fetches", async () => {
    const fetch = vi.mocked(deepFetchEvent);
    fetch.mockClear();
    fetch.mockResolvedValueOnce({
      externalId: "4821",
      requests: 0,
      players: 0,
      decks: 0,
      dropped: 0,
      stagedMatches: 0,
      liveMatches: 0,
      phases: 0,
      acceptedPlayers: 0,
      skippedPlayers: 0,
      cutShort: true,
      progressed: false,
      errors: [],
    });
    const detail = () =>
      detailRow({
        display_status: "complete",
        start_datetime: "2026-08-19T09:00:00Z",
        tournament_phases: [{ rounds: [{ id: 901, status: "complete", round_number: 1 }] }],
      });
    const row = dueRow({ displayStatus: "complete", checkStage: 0, resultsFetchedAt: FETCHED_AT });
    const first = fakeDeps({ due: [row], detail, heldRounds: [] });

    await processRechecks(first.deps);

    expect(first.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 24 * HOUR_MS),
        checkStage: 0,
        failingSince: null,
      },
    ]);

    const second = fakeDeps({ due: [{ ...row, ...first.writes[0] }], detail, heldRounds: [] });

    await processRechecks(second.deps);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(second.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 24 * HOUR_MS),
        checkStage: 1,
        failingSince: null,
      },
    ]);
  });

  it("reports an empty queue as a no-op run", async () => {
    const { deps, writes } = fakeDeps({ due: [], detail: () => detailRow() });

    const result = await processRechecks(deps);

    expect(result).toMatchObject({ due: 0, processed: 0, fetched: 0 });
    expect(writes).toEqual([]);
  });

  it("writes running totals after each visited row when given a run id", async () => {
    const { deps, progress } = fakeDeps({
      due: [dueRow(), dueRow({ externalId: "4822" })],
      detail: () => detailRow(),
    });

    await processRechecks(deps, { runId: "run-1" });

    expect(progress).toHaveLength(2);
    expect(progress[0]).toMatchObject({ due: 1, processed: 1 });
    expect(progress[1]).toMatchObject({ due: 2, processed: 2 });
  });

  it("stops after the row it was on once the run is asked to", async () => {
    const { deps, writes } = fakeDeps({
      due: [dueRow(), dueRow({ externalId: "4822" }), dueRow({ externalId: "4823" })],
      detail: () => detailRow(),
      stored: { cancelRequested: true },
    });

    const result = await processRechecks(deps, { runId: "run-1" });

    expect(result.cancelRequested).toBe(true);
    expect(result.processed).toBe(1);
    expect(writes.map((write) => write.externalId)).toEqual(["4821"]);
    expect(result.errors).toEqual(["Cancelled from the admin panel"]);
  });

  it("keeps going for a run nobody asked to stop", async () => {
    const { deps } = fakeDeps({
      due: [dueRow(), dueRow({ externalId: "4822" })],
      detail: () => detailRow(),
      stored: { cancelRequested: false },
    });

    const result = await processRechecks(deps, { runId: "run-1" });

    expect(result).toMatchObject({ processed: 2, cancelRequested: false });
  });

  it("keeps the pass alive when one event's fetch throws, and takes it out of the queue", async () => {
    vi.mocked(deepFetchEvent).mockRejectedValueOnce(
      new Error("MAX_PARAMETERS_EXCEEDED: Max number of parameters (65534) exceeded"),
    );
    const { deps, writes } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2 }), dueRow({ externalId: "4822" })],
      detail: (externalId) =>
        externalId === "4821"
          ? detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" })
          : detailRow({ id: 4822 }),
      mirroredStandings: [],
    });

    const result = await processRechecks(deps);

    expect(result.errors[0]).toContain("MAX_PARAMETERS_EXCEEDED");
    expect(writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + HOUR_MS),
        checkStage: 2,
        failingSince: NOW,
      },
      {
        externalId: "4822",
        nextCheckAt: new Date("2026-08-25T09:00:00Z"),
        checkStage: 0,
        failingSince: null,
      },
    ]);
    expect(result.processed).toBe(1);
  });

  it("counts a pass that only collected failures as work, not as a no-op run", async () => {
    vi.mocked(deepFetchEvent).mockRejectedValueOnce(new Error("promotion failed"));
    const { deps } = fakeDeps({
      due: [dueRow({ displayStatus: "complete", checkStage: 2 })],
      detail: () =>
        detailRow({ display_status: "complete", start_datetime: "2026-08-19T09:00:00Z" }),
      mirroredStandings: [],
    });

    const result = await processRechecks(deps);

    expect(result.processed).toBe(0);
    expect(isRecheckNoop(result)).toBe(false);
  });

  it("writes no progress without a run id", async () => {
    const { deps, progress } = fakeDeps({ due: [dueRow()], detail: () => detailRow() });

    await processRechecks(deps);

    expect(progress).toEqual([]);
  });

  it("keeps paging through the queue until it is empty", async () => {
    const due = Array.from({ length: 150 }, (_, index) =>
      dueRow({ externalId: String(5000 + index) }),
    );
    const { deps, writes } = fakeDeps({ due, detail: () => detailRow() });

    const result = await processRechecks(deps);

    expect(result).toMatchObject({ due: 150, processed: 150 });
    expect(new Set(writes.map((write) => write.externalId)).size).toBe(150);
  });

  it("defers a blocked event six hours without advancing its ladder, then visits it as before", async () => {
    const blocked = fakeDeps({
      due: [dueRow({ checkStage: 2 })],
      detail: () => new SourceBlockedError("challenge page"),
    });

    const result = await processRechecks(blocked.deps);

    expect(result.blocked).toBe(true);
    expect(blocked.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date(NOW.getTime() + 6 * 60 * 60 * 1000),
        checkStage: 2,
      },
    ]);

    const later = fakeDeps({ due: [dueRow({ checkStage: 2 })], detail: () => detailRow() });
    await processRechecks(later.deps);

    expect(later.writes).toEqual([
      {
        externalId: "4821",
        nextCheckAt: new Date("2026-08-25T09:00:00Z"),
        checkStage: 0,
        failingSince: null,
      },
    ]);
  });

  it("visits a row once per pass even when its write leaves it due", async () => {
    const { deps } = fakeDeps({ due: [dueRow()], detail: () => detailRow() });
    deps.repos.uvsgamesEvents.setRecheck = () => Promise.resolve();

    const result = await processRechecks(deps);

    expect(result.processed).toBe(1);
  });

  it("visits nothing once the time budget is spent", async () => {
    const { deps, writes } = fakeDeps({ due: [dueRow()], detail: () => detailRow() });

    const result = await processRechecks(deps, { budgetMs: 0 });

    expect(result.processed).toBe(0);
    expect(writes).toEqual([]);
  });

  it("reads the recent listing first when asked, and reports what it re-armed", async () => {
    vi.mocked(refreshRecentListing).mockResolvedValueOnce({
      rows: 1200,
      autoAccepted: 3,
      autoHeld: 0,
      pulledForward: 42,
      errors: ["2026-08-19 page 2: HTTP 502"],
    });
    const { deps } = fakeDeps({ due: [], detail: () => detailRow() });

    const result = await processRechecks(deps, { listing: true });

    expect(result).toMatchObject({ listed: 1200, pulledForward: 42 });
    expect(result.errors).toEqual(["Listing: 2026-08-19 page 2: HTTP 502"]);
    expect(isRecheckNoop({ ...result, errors: [] })).toBe(false);
  });

  it("skips the listing unless asked", async () => {
    vi.mocked(refreshRecentListing).mockClear();
    const { deps } = fakeDeps({ due: [], detail: () => detailRow() });

    const result = await processRechecks(deps);

    expect(result.listed).toBeNull();
    expect(vi.mocked(refreshRecentListing)).not.toHaveBeenCalled();
  });
});

describe("fetchEventNow", () => {
  const finished = (overrides: Partial<UvsgamesRecheckRow> = {}) =>
    dueRow({ displayStatus: "complete", resultsFetchedAt: NOW, ...overrides });

  it("moves a finished event to its first revisit once its results are in", async () => {
    const { deps, writes } = fakeDeps({ due: [], detail: () => detailRow(), byKey: finished() });

    await fetchEventNow(deps, finished());

    expect(writes).toEqual([
      { externalId: "4821", nextCheckAt: new Date(NOW.getTime() + 24 * HOUR_MS), checkStage: 1 },
    ]);
  });

  it("leaves the queue alone when the fetch stored no results", async () => {
    const { deps, writes } = fakeDeps({
      due: [],
      detail: () => detailRow(),
      byKey: finished({ resultsFetchedAt: FETCHED_AT }),
    });

    await fetchEventNow(deps, finished());

    expect(writes).toEqual([]);
  });

  it("leaves an event that is still running, or already past its first visit, alone", async () => {
    const running = fakeDeps({
      due: [],
      detail: () => detailRow(),
      byKey: finished({ displayStatus: "inProgress" }),
    });
    const revisited = fakeDeps({
      due: [],
      detail: () => detailRow(),
      byKey: finished({ checkStage: 2 }),
    });

    await fetchEventNow(running.deps, finished());
    await fetchEventNow(revisited.deps, finished());

    expect(running.writes).toEqual([]);
    expect(revisited.writes).toEqual([]);
  });

  it("clears an earlier failure streak once the fetch stored results", async () => {
    const { deps, cleared } = fakeDeps({
      due: [],
      detail: () => detailRow(),
      byKey: finished({ checkStage: 2 }),
    });

    await fetchEventNow(deps, finished());

    expect(cleared).toEqual(["4821"]);
  });

  it("keeps the failure streak when the fetch stored no results", async () => {
    const { deps, cleared } = fakeDeps({
      due: [],
      detail: () => detailRow(),
      byKey: finished({ resultsFetchedAt: FETCHED_AT }),
    });

    await fetchEventNow(deps, finished());

    expect(cleared).toEqual([]);
  });
});

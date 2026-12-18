import { createLogger } from "@openrift/shared/logger";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../../deps.js";
import type { PlayriftboundListRow } from "../../repositories/playriftbound-events.js";
import { autoAcceptPlayriftboundEvents } from "./playriftbound-accept.js";
import type { PlayriftboundClient } from "./playriftbound-client.js";
import { PlayriftboundBlockedError, PlayriftboundRefusedError } from "./playriftbound-client.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import { importPlayriftboundEvent, runPlayriftboundImport } from "./playriftbound-import.js";
import { fetchPlayriftboundEvent } from "./playriftbound-sync.js";
import { RunDeadlineError } from "./source-http.js";

vi.mock("./playriftbound-accept.js", () => ({
  autoAcceptPlayriftboundEvents: vi.fn(() =>
    Promise.resolve({ considered: 1, accepted: 1, held: 0, failed: 0, errors: [] }),
  ),
}));

vi.mock("./playriftbound-sync.js", () => ({
  fetchPlayriftboundEvent: vi.fn(() => Promise.resolve({ errors: [], blockedUntil: null })),
}));

const NOW = new Date("2026-12-17T12:00:00Z");
const ID = "117000000000000001";
const ORGANIZER_ID = "019f0000-0000-7000-8000-000000000001";
const LOCATE = { locateOrganizer: true };

const TOURNAMENT = {
  id: ID,
  name: "Summoner Skirmish",
  startsAt: "2026-12-11T19:00:00Z",
  organizerId: ORGANIZER_ID,
  visibility: "UNLISTED",
  registrantCounts: [{ status: "REGISTERED", count: 64 }],
  config: {
    __typename: "RiftboundTournamentConfig",
    tournamentType: "REGIONAL",
    format: "CONSTRUCTED",
    playerFormat: "ONE_V_ONE",
  },
  tournamentLocation: { city: "Bandle City", latitude: 36.13, longitude: -115.15 },
};

const ANSWERS: Record<string, unknown> = {
  GetCompeteTournamentForRiftboundPlayer: { competeTournaments: [TOURNAMENT] },
  OrganizerSummary: { organizerSummary: { id: ORGANIZER_ID, name: "Bandle City Games" } },
};

function storedRow(overrides: Partial<PlayriftboundListRow> = {}): PlayriftboundListRow {
  return {
    tournamentId: ID,
    name: "Summoner Skirmish",
    metaEventId: "live-1",
    metaEventSlug: "summoner-skirmish",
    isListed: true,
    ...overrides,
  } as PlayriftboundListRow;
}

function fakeDeps(
  options: {
    answers?: Record<string, unknown>;
    failWith?: Error;
    known?: PlayriftboundListRow;
    stored?: PlayriftboundListRow;
    priorRun?: { result: unknown };
    running?: boolean;
    storeFails?: boolean;
  } = {},
) {
  const answers = options.answers ?? ANSWERS;
  const queries: string[] = [];
  const upserted: unknown[] = [];
  const organizers: unknown[] = [];
  const finished: unknown[] = [];
  let stored = options.known;
  const client: PlayriftboundClient = {
    blocked: false,
    requests: 0,
    query: <T>(operationName: string): Promise<T> => {
      queries.push(operationName);
      return options.failWith === undefined
        ? Promise.resolve(answers[operationName] as T)
        : Promise.reject(options.failWith);
    },
  };
  const repos = {
    playriftboundEvents: {
      byKey: () => Promise.resolve(stored),
      upsertOrganizers: (rows: unknown[]) => {
        organizers.push(...rows);
        return Promise.resolve();
      },
      upsertBatch: (rows: unknown[]) => {
        if (options.storeFails === true) {
          return Promise.reject(new Error("connection lost"));
        }
        upserted.push(...rows);
        stored = options.stored ?? storedRow();
        return Promise.resolve({ inserted: [ID], changed: [], unchanged: [] });
      },
    },
    jobRuns: {
      getLatestForResume: () => Promise.resolve(options.priorRun ?? null),
      getRunning: () =>
        Promise.resolve(options.running === true ? { id: "run-0", lastSeenAt: new Date() } : null),
      start: () => Promise.resolve({ id: "run-1" }),
      succeed: (_id: string, values: unknown) => {
        finished.push(values);
        return Promise.resolve();
      },
      fail: () => Promise.resolve(),
      failStale: () => Promise.resolve(false),
    },
  } as unknown as Repos;
  const deps: PlayriftboundSyncDeps = {
    repos,
    transact: (() => {
      throw new Error("unused");
    }) as unknown as Transact,
    client,
    log: createLogger("test"),
    now: () => NOW,
  };
  return { deps, queries, upserted, organizers, finished };
}

beforeEach(() => {
  vi.mocked(autoAcceptPlayriftboundEvents).mockClear();
  vi.mocked(fetchPlayriftboundEvent).mockClear();
});

describe("importPlayriftboundEvent", () => {
  it("stores an unlisted event with its organizer, then publishes and fetches it", async () => {
    const { deps, upserted, organizers } = fakeDeps();
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result.status).toBe("imported");
    expect(upserted).toEqual([
      expect.objectContaining({ tournamentId: ID, organizerId: ORGANIZER_ID, isListed: false }),
    ]);
    expect(organizers).toEqual([
      expect.objectContaining({ id: ORGANIZER_ID, name: "Bandle City Games", latitude: 36.13 }),
    ]);
    expect(autoAcceptPlayriftboundEvents).toHaveBeenCalledWith(deps, [ID]);
    expect(fetchPlayriftboundEvent).toHaveBeenCalledOnce();
  });

  it("leaves results to triage when the event stays unpublished", async () => {
    const { deps } = fakeDeps({ stored: storedRow({ metaEventId: null, metaEventSlug: null }) });
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result.status).toBe("imported");
    expect(fetchPlayriftboundEvent).not.toHaveBeenCalled();
  });

  it("reports an id the source does not know", async () => {
    const { deps, upserted } = fakeDeps({
      answers: { GetCompeteTournamentForRiftboundPlayer: { competeTournaments: [] } },
    });
    expect(await importPlayriftboundEvent(deps, ID, LOCATE)).toEqual({ status: "not_found" });
    expect(upserted).toEqual([]);
  });

  it("reports an event of another game as not found", async () => {
    const { deps } = fakeDeps({
      answers: {
        ...ANSWERS,
        GetCompeteTournamentForRiftboundPlayer: {
          competeTournaments: [{ ...TOURNAMENT, config: { __typename: "TftTournamentConfig" } }],
        },
      },
    });
    expect(await importPlayriftboundEvent(deps, ID, LOCATE)).toEqual({ status: "not_found" });
  });

  it("reports an event the source refuses to show as not found", async () => {
    const { deps, upserted } = fakeDeps({
      failWith: new PlayriftboundRefusedError("GetCompeteTournamentForRiftboundPlayer: FORBIDDEN"),
    });
    expect(await importPlayriftboundEvent(deps, ID, LOCATE)).toEqual({ status: "not_found" });
    expect(upserted).toEqual([]);
  });

  it("keeps the event when the organizer's name is refused", async () => {
    const { deps, organizers, upserted } = fakeDeps();
    const query = deps.client.query.bind(deps.client);
    deps.client.query = <T>(operationName: string, variables: Record<string, unknown>) =>
      operationName === "OrganizerSummary"
        ? Promise.reject(new PlayriftboundRefusedError("OrganizerSummary: NOT_FOUND"))
        : query<T>(operationName, variables);
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result.status).toBe("imported");
    expect(organizers).toEqual([]);
    expect(upserted).toEqual([expect.objectContaining({ tournamentId: ID, organizerId: null })]);
  });

  it("does not cool the source down over a refused query", async () => {
    const { deps } = fakeDeps({
      failWith: new PlayriftboundRefusedError(
        "GetCompeteTournamentForRiftboundPlayer: GRAPHQL_VALIDATION_FAILED",
        true,
      ),
    });
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result).toMatchObject({ status: "unavailable", blockedUntil: null });
  });

  it("stays imported when the time budget ends during the results fetch", async () => {
    vi.mocked(fetchPlayriftboundEvent).mockRejectedValueOnce(new RunDeadlineError("/api/gql"));
    const { deps } = fakeDeps();
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result).toMatchObject({ status: "imported", errors: [expect.any(String)] });
  });

  it("turns a block into a cool-down", async () => {
    const { deps } = fakeDeps({ failWith: new PlayriftboundBlockedError("/api/gql") });
    const result = await importPlayriftboundEvent(deps, ID, LOCATE);
    expect(result).toMatchObject({ status: "unavailable", blockedUntil: expect.any(String) });
  });
});

describe("runPlayriftboundImport", () => {
  it("answers a stored event without a run or a request", async () => {
    const { deps, queries, finished } = fakeDeps({ known: storedRow() });
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("known");
    expect(queries).toEqual([]);
    expect(finished).toEqual([]);
  });

  it("reads an unlisted event that is still unpublished again", async () => {
    const { deps, queries } = fakeDeps({
      known: storedRow({ isListed: false, metaEventId: null, metaEventSlug: null }),
    });
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("imported");
    expect(queries).toContain("GetCompeteTournamentForRiftboundPlayer");
  });

  it("reads a listed event again that never reached the archive", async () => {
    const { deps, upserted } = fakeDeps({
      known: storedRow({ isListed: true, metaEventId: null, metaEventSlug: null }),
    });
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("imported");
    expect(upserted).toEqual([expect.objectContaining({ tournamentId: ID, isListed: false })]);
  });

  it("stores the organizer of a user's import without coordinates", async () => {
    const { deps, organizers } = fakeDeps();
    await runPlayriftboundImport(deps, ID, "api");
    expect(organizers).toEqual([
      expect.objectContaining({ id: ORGANIZER_ID, latitude: null, longitude: null }),
    ]);
  });

  it("answers busy while another event fetch runs", async () => {
    const { deps, queries } = fakeDeps({ running: true });
    expect(await runPlayriftboundImport(deps, ID, "api")).toEqual({ status: "busy" });
    expect(queries).toEqual([]);
  });

  it("reports a failure that is not the source's", async () => {
    const { deps } = fakeDeps({ storeFails: true });
    expect(await runPlayriftboundImport(deps, ID, "api")).toEqual({
      status: "failed",
      errors: ["connection lost"],
    });
  });

  it("records a block in the run, so the source's other jobs wait", async () => {
    const { deps, finished } = fakeDeps({ failWith: new PlayriftboundBlockedError("/api/gql") });
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("unavailable");
    expect(finished).toEqual([
      expect.objectContaining({
        result: expect.objectContaining({ blockedUntil: expect.any(String) }),
      }),
    ]);
  });

  it("records a block the results fetch ran into", async () => {
    vi.mocked(fetchPlayriftboundEvent).mockResolvedValueOnce({
      errors: ["refused"],
      blockedUntil: "2026-12-17T18:00:00.000Z",
    } as Awaited<ReturnType<typeof fetchPlayriftboundEvent>>);
    const { deps, finished } = fakeDeps();
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("imported");
    expect(finished).toEqual([
      expect.objectContaining({
        result: expect.objectContaining({ blockedUntil: "2026-12-17T18:00:00.000Z" }),
      }),
    ]);
  });

  it("does not ask the source while it cools down", async () => {
    const { deps, queries } = fakeDeps({
      priorRun: { result: { blockedUntil: "2026-12-17T18:00:00Z" } },
    });
    const result = await runPlayriftboundImport(deps, ID, "api");
    expect(result.status).toBe("unavailable");
    expect(queries).toEqual([]);
  });
});

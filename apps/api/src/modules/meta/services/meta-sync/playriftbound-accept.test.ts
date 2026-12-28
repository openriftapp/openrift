import { createLogger } from "@openrift/shared/logger";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../../deps.js";
import type { PlayriftboundListRow } from "../../repositories/playriftbound-events.js";
import { promoteNewEvent } from "../meta-promote.js";
import {
  acceptPlayriftboundEvent,
  autoAcceptPlayriftboundBacklog,
  autoAcceptPlayriftboundEvents,
} from "./playriftbound-accept.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";
import type { SameStoreLiveEvent } from "./same-store-guard.js";

vi.mock("../meta-promote.js", () => ({
  promoteNewEvent: vi.fn(() =>
    Promise.resolve({ metaEventId: "live-1", slug: "summoner-skirmish", created: true }),
  ),
}));

const NOW = new Date("2026-10-18T12:00:00Z");

function row(overrides: Partial<PlayriftboundListRow> = {}): PlayriftboundListRow {
  return {
    heldBy: null,
    tournamentId: "117000000000000001",
    organizerId: "org-1",
    name: "Summoner Skirmish",
    // The evening of the 17th in Los Angeles.
    startAt: new Date("2026-10-18T02:00:00Z"),
    tournamentType: "SUMMONER_SKIRMISH",
    format: "CONSTRUCTED",
    playerFormat: "ONE_V_ONE",
    participantCapacity: 64,
    registeredCount: 40,
    waitlistedCount: 0,
    pricing: "PAID",
    entryFeeCurrency: "USD",
    entryFeeMinor: 1500,
    contentHash: "hash",
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    missingSince: null,
    structure: null,
    matchFormat: null,
    roundCount: null,
    roundsPlayed: null,
    roundsFinalized: null,
    sourceUpdatedAt: null,
    deckSubmissionPolicy: null,
    deckSubmissionDueAt: null,
    triage: "new",
    metaEventId: null,
    metaEventSlug: null,
    organizerName: "Piltover Hobbies",
    storeId: null,
    organizerCity: "Los Angeles",
    organizerAddress: null,
    organizerLongitude: -118.24,
    nextCheckAt: null,
    checkStage: 0,
    resultsFetchedAt: null,
    deckPolicyReadAt: null,
    isListed: true,
    stagedPlayerCount: 0,
    stagedMatchCount: 0,
    ...overrides,
  };
}

interface HoldWrite {
  provider: string;
  keys: string[];
  held: Record<string, string>;
}

function holdRecorder(holds: HoldWrite[]) {
  return (provider: string, keys: readonly string[], held: ReadonlyMap<string, string>) => {
    holds.push({ provider, keys: [...keys], held: Object.fromEntries(held) });
    return Promise.resolve();
  };
}

function fakeDeps(
  options: {
    minPlayers?: number | null;
    rows?: PlayriftboundListRow[];
    live?: SameStoreLiveEvent[];
    holdWriteFails?: boolean;
  } = {},
) {
  const rechecks: unknown[] = [];
  const holds: HoldWrite[] = [];
  const newKeys = vi.fn(() => Promise.resolve((options.rows ?? []).map((r) => r.tournamentId)));
  const deps: PlayriftboundSyncDeps = {
    repos: {
      meta: {
        eventsAtStoresOutside: () => Promise.resolve(options.live ?? []),
        reconcileSameStoreHolds: options.holdWriteFails
          ? vi
              .fn()
              .mockRejectedValueOnce(new Error("hold points at a deleted event"))
              .mockResolvedValue(undefined)
          : holdRecorder(holds),
      },
      uvsgamesEvents: {
        settings: () =>
          Promise.resolve({
            autoAcceptMinPlayers: "minPlayers" in options ? options.minPlayers : 32,
          }),
      },
      playriftboundEvents: {
        unacceptedByKeys: (ids: readonly string[]) =>
          Promise.resolve((options.rows ?? []).filter((r) => ids.includes(r.tournamentId))),
        newKeys,
        setRecheck: (id: string, values: unknown) => {
          rechecks.push({ id, values });
          return Promise.resolve();
        },
      },
    } as unknown as Repos,
    transact: (() => Promise.reject(new Error("no writes here"))) as unknown as Transact,
    client: {
      requests: 0,
      blocked: false,
      query: () => Promise.reject(new Error("no reads here")),
    },
    log: createLogger("test"),
    now: () => NOW,
  };
  return { deps, rechecks, newKeys, holds };
}

describe("acceptPlayriftboundEvent", () => {
  beforeEach(() => {
    vi.mocked(promoteNewEvent).mockClear();
  });

  it("files the event under the store's local day and queues it for an immediate visit", async () => {
    const { deps, rechecks } = fakeDeps();
    await acceptPlayriftboundEvent(deps, row());
    expect(promoteNewEvent).toHaveBeenCalledWith(
      deps.repos,
      "playriftbound",
      "117000000000000001",
      {
        name: "Summoner Skirmish",
        eventDate: "2026-10-17",
        format: "constructed",
        sourceUrl: "https://playriftbound.com/en-US/events/117000000000000001",
      },
    );
    expect(rechecks).toEqual([
      { id: "117000000000000001", values: { nextCheckAt: NOW, checkStage: 0, failingSince: null } },
    ]);
  });
});

describe("autoAcceptPlayriftboundEvents", () => {
  beforeEach(() => {
    vi.mocked(promoteNewEvent).mockClear();
  });

  it("accepts fields at or above the threshold and skips team events", async () => {
    const rows = [
      row({ tournamentId: "1", registeredCount: 32 }),
      row({ tournamentId: "2", registeredCount: 31 }),
      row({ tournamentId: "3", registeredCount: 64, playerFormat: "TWO_V_TWO" }),
      row({ tournamentId: "4", registeredCount: null }),
    ];
    const { deps } = fakeDeps({ rows });
    const summary = await autoAcceptPlayriftboundEvents(deps, ["1", "2", "3", "4"]);
    expect(summary).toEqual({ considered: 4, accepted: 1, held: 0, failed: 0, errors: [] });
    expect(vi.mocked(promoteNewEvent).mock.calls.map((call) => call[2])).toEqual(["1"]);
  });

  it("does nothing while the threshold is off", async () => {
    const { deps } = fakeDeps({ minPlayers: null, rows: [row()] });
    const summary = await autoAcceptPlayriftboundEvents(deps, ["117000000000000001"]);
    expect(summary.considered).toBe(0);
    expect(promoteNewEvent).not.toHaveBeenCalled();
  });

  it("records a failed accept and carries on", async () => {
    vi.mocked(promoteNewEvent).mockRejectedValueOnce(new Error("slug taken"));
    const rows = [row({ tournamentId: "1" }), row({ tournamentId: "2" })];
    const { deps } = fakeDeps({ rows });
    const summary = await autoAcceptPlayriftboundEvents(deps, ["1", "2"]);
    expect(summary.accepted).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.errors[0]).toMatch(/slug taken/u);
  });
});

describe("same-store guard", () => {
  beforeEach(() => {
    vi.mocked(promoteNewEvent).mockClear();
  });

  it("holds an event another source already archived at the same store within a day", async () => {
    const { deps, holds } = fakeDeps({
      rows: [row({ tournamentId: "1", name: "Summoner Skirmish" })],
      live: [
        {
          id: "uvs-live",
          name: "Summoner Skirmish",
          eventDate: "2026-10-17",
          organizer: "Piltover Hobbies",
          storeIds: [],
        },
      ],
    });
    const summary = await autoAcceptPlayriftboundEvents(deps, ["1"]);
    expect(summary).toMatchObject({ accepted: 0, held: 1 });
    expect(promoteNewEvent).not.toHaveBeenCalled();
    expect(holds).toEqual([{ provider: "playriftbound", keys: ["1"], held: { "1": "uvs-live" } }]);
  });

  it("holds an event at a store another source lists under a different name", async () => {
    const { deps } = fakeDeps({
      rows: [row({ tournamentId: "1", name: "Summoner Skirmish", storeId: "store-1" })],
      live: [
        {
          id: "uvs-live",
          name: "Summoner Skirmish",
          eventDate: "2026-10-17",
          organizer: "Shurima Card Hall",
          storeIds: ["store-1"],
        },
      ],
    });
    expect(await autoAcceptPlayriftboundEvents(deps, ["1"])).toMatchObject({
      accepted: 0,
      held: 1,
    });
  });

  it("releases the holds of judged keys it no longer holds", async () => {
    const { deps, holds } = fakeDeps({ rows: [row({ tournamentId: "1" })] });
    await autoAcceptPlayriftboundEvents(deps, ["1", "2"]);
    expect(holds).toEqual([{ provider: "playriftbound", keys: ["1", "2"], held: {} }]);
  });

  it("records a failed hold write and carries on with the next page", async () => {
    const fillers = Array.from({ length: 999 }, (_, index) => `filler-${index}`);
    const { deps } = fakeDeps({
      rows: [row({ tournamentId: "1" }), row({ tournamentId: "2" })],
      holdWriteFails: true,
    });

    const summary = await autoAcceptPlayriftboundEvents(deps, ["1", ...fillers, "2"]);

    expect(summary.accepted).toBe(2);
    expect(summary.errors).toEqual(["Same-store holds: hold points at a deleted event"]);
  });
});

describe("autoAcceptPlayriftboundBacklog", () => {
  it("runs the rule over every row still awaiting triage", async () => {
    const { deps, newKeys } = fakeDeps({ rows: [row()] });
    const summary = await autoAcceptPlayriftboundBacklog(deps);
    expect(newKeys).toHaveBeenCalledTimes(1);
    expect(summary.accepted).toBe(1);
  });
});

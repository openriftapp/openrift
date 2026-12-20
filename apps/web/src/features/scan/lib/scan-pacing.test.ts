import { IDLE_AFTER_NO_WINNER_FRAMES } from "@openrift/shared/scan/session-options";
import { describe, expect, it } from "vitest";

import {
  ACTIVE_FRAME_INTERVAL_MS,
  IDLE_PACE_DELAY_MS,
  PUBLISH_THROTTLE_MS,
  SETTLE_TRUST_MS,
  createFpsWindow,
  frameDelayMs,
  idlePaceStart,
  nextIdlePace,
  publishDue,
  settleBlocksFrame,
  shouldPaceFrame,
} from "./scan-pacing";

function idleFor(frames: number, totalMs: number) {
  let pace = idlePaceStart();
  for (let frame = 0; frame < frames; frame++) {
    pace = nextIdlePace(pace, false, totalMs);
  }
  return pace;
}

describe("nextIdlePace", () => {
  it("counts frames that found nothing plausible", () => {
    expect(nextIdlePace({ streak: 2, lastTotalMs: 0 }, false, 500)).toEqual({
      streak: 3,
      lastTotalMs: 500,
    });
  });

  it("resets the streak on a plausible frame", () => {
    expect(nextIdlePace({ streak: 9, lastTotalMs: 500 }, true, 40).streak).toBe(0);
  });
});

describe("shouldPaceFrame", () => {
  it("paces a long idle streak of slow frames", () => {
    expect(shouldPaceFrame(idleFor(IDLE_AFTER_NO_WINNER_FRAMES, 500), false)).toBe(true);
  });

  it("paces a long idle streak on fast devices too", () => {
    expect(shouldPaceFrame(idleFor(IDLE_AFTER_NO_WINNER_FRAMES, 30), false)).toBe(true);
  });

  it("keeps active speed while the streak is short", () => {
    expect(shouldPaceFrame(idleFor(IDLE_AFTER_NO_WINNER_FRAMES - 1, 500), false)).toBe(false);
  });

  it("never paces a sweep, which passes each card only briefly", () => {
    expect(shouldPaceFrame(idleFor(IDLE_AFTER_NO_WINNER_FRAMES, 500), true)).toBe(false);
  });
});

describe("frameDelayMs", () => {
  it("returns the remaining active interval for fast frames", () => {
    expect(frameDelayMs(idlePaceStart(), false, 40)).toBe(ACTIVE_FRAME_INTERVAL_MS - 40);
  });

  it("returns 0 when a slow frame already exceeded the active interval", () => {
    expect(frameDelayMs(idlePaceStart(), false, ACTIVE_FRAME_INTERVAL_MS + 50)).toBe(0);
  });

  it("returns the idle delay once the idle streak is reached", () => {
    expect(frameDelayMs(idleFor(IDLE_AFTER_NO_WINNER_FRAMES, 30), false, 30)).toBe(
      IDLE_PACE_DELAY_MS,
    );
  });

  it("returns 0 during a sweep", () => {
    expect(frameDelayMs(idleFor(IDLE_AFTER_NO_WINNER_FRAMES, 30), true, 10)).toBe(0);
  });
});

describe("settleBlocksFrame", () => {
  const disturbed = { disturbed: true, at: 1000 };

  it("blocks a frame taken while the card is still moving", () => {
    expect(settleBlocksFrame(disturbed, 1000 + SETTLE_TRUST_MS - 1, false)).toBe(true);
  });

  it("lets frames through once the disturbance is old enough", () => {
    expect(settleBlocksFrame(disturbed, 1000 + SETTLE_TRUST_MS, false)).toBe(false);
  });

  it("lets frames through while nothing is moving", () => {
    expect(settleBlocksFrame({ disturbed: false, at: 1000 }, 1100, false)).toBe(false);
  });

  it("exempts a capture-mode tap, which always runs", () => {
    expect(settleBlocksFrame(disturbed, 1100, true)).toBe(false);
  });
});

describe("publishDue", () => {
  it("throttles a second readout inside the window", () => {
    expect(publishDue(1000, 1000 + PUBLISH_THROTTLE_MS - 1, false)).toBe(false);
  });

  it("publishes once the window has passed", () => {
    expect(publishDue(1000, 1000 + PUBLISH_THROTTLE_MS, false)).toBe(true);
  });

  it("publishes a forced readout immediately, so a lock never feels delayed", () => {
    expect(publishDue(1000, 1001, true)).toBe(true);
  });
});

describe("createFpsWindow", () => {
  it("counts the frames inside the trailing window", () => {
    const window = createFpsWindow(1000);
    window.sample(0);
    window.sample(500);
    expect(window.sample(900)).toBe(3);
  });

  it("drops frames that fell out of the window", () => {
    const window = createFpsWindow(1000);
    window.sample(0);
    window.sample(500);
    expect(window.sample(1200)).toBe(2);
  });

  it("keeps a frame exactly on the window edge", () => {
    const window = createFpsWindow(1000);
    window.sample(0);
    expect(window.sample(1000)).toBe(2);
  });

  it("starts over on clear", () => {
    const window = createFpsWindow(1000);
    window.sample(0);
    window.clear();
    expect(window.sample(100)).toBe(1);
  });
});

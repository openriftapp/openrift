import { IDLE_AFTER_NO_WINNER_FRAMES } from "@openrift/shared/scan/session-options";

export const ACTIVE_FRAME_INTERVAL_MS = 150;
export const IDLE_PACE_DELAY_MS = 300;
export const PAUSED_POLL_MS = 250;
export const SETTLE_TRUST_MS = 500;
export const PUBLISH_THROTTLE_MS = 150;
const FPS_WINDOW_MS = 1000;

export interface IdlePace {
  streak: number;
  lastTotalMs: number;
}

export function idlePaceStart(): IdlePace {
  return { streak: 0, lastTotalMs: 0 };
}

/**
 * Same reset rule as the session's idle backoff, so pacing lifts on the same
 * frame the full search returns.
 */
export function nextIdlePace(pace: IdlePace, plausible: boolean, totalMs: number): IdlePace {
  return { streak: plausible ? 0 : pace.streak + 1, lastTotalMs: totalMs };
}

export function shouldPaceFrame(pace: IdlePace, sweeping: boolean): boolean {
  return !sweeping && pace.streak >= IDLE_AFTER_NO_WINNER_FRAMES;
}

/**
 * Keeps fast devices from spinning WASM inference back-to-back while leaving
 * sweeps unthrottled and backing off further when the guide is idle.
 */
export function frameDelayMs(pace: IdlePace, sweeping: boolean, elapsedMs: number): number {
  if (sweeping) {
    return 0;
  }
  if (shouldPaceFrame(pace, sweeping)) {
    return IDLE_PACE_DELAY_MS;
  }
  return Math.max(0, ACTIVE_FRAME_INTERVAL_MS - elapsedMs);
}

/**
 * Mid-swap frames are blurred or half-occluded; the placement watcher's
 * verdict gates them out. Capture mode is exempt: a tap always runs.
 */
export function settleBlocksFrame(
  settling: { disturbed: boolean; at: number },
  now: number,
  capturing: boolean,
): boolean {
  return settling.disturbed && now - settling.at < SETTLE_TRUST_MS && !capturing;
}

/**
 * The numbers are unreadable faster than this anyway. A lock publishes
 * immediately so it never feels delayed.
 */
export function publishDue(lastPublishAt: number, now: number, force: boolean): boolean {
  return force || now - lastPublishAt >= PUBLISH_THROTTLE_MS;
}

export interface FpsWindow {
  sample: (now: number) => number;
  clear: () => void;
}

export function createFpsWindow(windowMs = FPS_WINDOW_MS): FpsWindow {
  let times: number[] = [];

  return {
    sample(now) {
      times.push(now);
      let oldest = times[0];
      while (oldest !== undefined && now - oldest > windowMs) {
        times.shift();
        oldest = times[0];
      }
      return times.length;
    },
    clear() {
      times = [];
    },
  };
}

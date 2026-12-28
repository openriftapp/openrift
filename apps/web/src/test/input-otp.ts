import { sleep } from "@openrift/shared/async";
import { afterAll } from "vitest";

/**
 * input-otp 1.5.0 sets state from timers of up to 50 ms that it never clears on unmount;
 * one that fires after the DOM globals are gone fails the run. Drop when it clears them.
 */
export function drainInputOtpTimers(): void {
  afterAll(() => sleep(100));
}

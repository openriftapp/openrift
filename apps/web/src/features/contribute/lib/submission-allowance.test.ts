import { describe, expect, it } from "vitest";

import { makeSubmissionSummary } from "@/test/factories";

import {
  msUntilAllowanceFrees,
  photoFitsBudget,
  photosUsedUp,
  submissionsUsedUp,
} from "./submission-allowance";

const NOW = new Date("2026-11-26T12:00:00.000Z");
const IN_TWO_HOURS = "2026-11-26T14:00:00.000Z";
const AN_HOUR_AGO = "2026-11-26T11:00:00.000Z";

describe("submissionsUsedUp", () => {
  it("is false while submissions remain", () => {
    const summary = makeSubmissionSummary({
      submissions: { used: 49, limit: 50, freesAt: IN_TWO_HOURS },
    });

    expect(submissionsUsedUp(summary, NOW)).toBe(false);
  });

  it("is true at the limit until the oldest submission leaves the window", () => {
    const summary = makeSubmissionSummary({
      submissions: { used: 50, limit: 50, freesAt: IN_TWO_HOURS },
    });

    expect(submissionsUsedUp(summary, NOW)).toBe(true);
  });

  it("frees the form once the summary's free time has passed", () => {
    const summary = makeSubmissionSummary({
      submissions: { used: 50, limit: 50, freesAt: AN_HOUR_AGO },
    });

    expect(submissionsUsedUp(summary, NOW)).toBe(false);
  });
});

describe("photosUsedUp", () => {
  it("counts the byte budget as well as the photo count", () => {
    const summary = makeSubmissionSummary({
      photos: { used: 3, limit: 50, freesAt: IN_TWO_HOURS, bytesUsed: 200, bytesLimit: 200 },
    });

    expect(photosUsedUp(summary, NOW)).toBe(true);
  });
});

describe("photoFitsBudget", () => {
  it("refuses a photo that would go over what is left of today's budget", () => {
    const summary = makeSubmissionSummary({
      photos: { used: 3, limit: 50, freesAt: IN_TWO_HOURS, bytesUsed: 195, bytesLimit: 200 },
    });

    expect(photoFitsBudget(summary, 5)).toBe(true);
    expect(photoFitsBudget(summary, 10)).toBe(false);
  });
});

describe("msUntilAllowanceFrees", () => {
  it("waits until the used-up allowance frees", () => {
    const summary = makeSubmissionSummary({
      submissions: { used: 50, limit: 50, freesAt: IN_TWO_HOURS },
    });

    expect(msUntilAllowanceFrees(summary, NOW)).toBe(2 * 60 * 60 * 1000);
  });

  it("does not poll while nothing is used up", () => {
    expect(msUntilAllowanceFrees(makeSubmissionSummary(), NOW)).toBe(false);
  });
});

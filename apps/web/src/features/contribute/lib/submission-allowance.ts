import type { CardSubmissionSummaryResponse } from "@openrift/shared/contracts/card-submissions";

interface Allowance {
  used: number;
  limit: number;
  freesAt: string | null;
}

/** A used-up allowance counts only until its oldest use leaves the window. */
function usedUp(allowance: Allowance, overBudget: boolean, now: Date): boolean {
  if (allowance.used < allowance.limit && !overBudget) {
    return false;
  }
  return allowance.freesAt === null || Date.parse(allowance.freesAt) > now.getTime();
}

export function submissionsUsedUp(
  summary: CardSubmissionSummaryResponse,
  now: Date = new Date(),
): boolean {
  return usedUp(summary.submissions, false, now);
}

export function photosUsedUp(
  summary: CardSubmissionSummaryResponse,
  now: Date = new Date(),
): boolean {
  const { photos } = summary;
  return usedUp(photos, photos.bytesUsed >= photos.bytesLimit, now);
}

/** The server checks a photo's own size against the byte budget before storing it. */
export function photoFitsBudget(summary: CardSubmissionSummaryResponse, size: number): boolean {
  return summary.photos.bytesUsed + size <= summary.photos.bytesLimit;
}

/** Milliseconds until the earliest used-up allowance frees up, or false when none is used up. */
export function msUntilAllowanceFrees(
  summary: CardSubmissionSummaryResponse,
  now: Date = new Date(),
): number | false {
  const waits = [
    submissionsUsedUp(summary, now) ? summary.submissions.freesAt : null,
    photosUsedUp(summary, now) ? summary.photos.freesAt : null,
  ].flatMap((freesAt) => (freesAt === null ? [] : [Date.parse(freesAt) - now.getTime()]));
  return waits.length === 0 ? false : Math.max(1000, Math.min(...waits));
}

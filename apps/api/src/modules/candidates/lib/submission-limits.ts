import { DAY_MS } from "@openrift/shared/format-date";

import type { Repos } from "../../../deps.js";
import type { MediaUploadLimits } from "../../../lib/media-upload.js";

const MB = 1024 * 1024;

const SUBMITTER_LIMITS: MediaUploadLimits = { count: 50, bytes: 200 * MB };

const TRUSTED_SUBMITTER_LIMITS: MediaUploadLimits = { count: 500, bytes: 2048 * MB };

/** Per-user caps on card submissions (`count`) and photo uploads in a rolling 24h window. */
export async function submitterLimits(
  repos: Pick<Repos, "cardSubmissions">,
  userId: string,
): Promise<MediaUploadLimits> {
  return (await repos.cardSubmissions.hasAcceptedByUser(userId))
    ? TRUSTED_SUBMITTER_LIMITS
    : SUBMITTER_LIMITS;
}

/** When the oldest use leaves the rolling window, as an ISO instant. */
export function allowanceFreesAt(oldestAt: Date | null): string | null {
  return oldestAt === null ? null : new Date(oldestAt.getTime() + DAY_MS).toISOString();
}

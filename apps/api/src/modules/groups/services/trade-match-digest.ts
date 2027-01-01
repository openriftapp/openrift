import { JOB_KIND } from "@openrift/shared/job-run-kinds";
import { groupPath } from "@openrift/shared/site-paths";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { sendChannelEmail } from "../../../email.js";
import type { DigestGroupSection } from "../../../emails/trade-emails.js";
import { buildTradeMatchDigestEmail } from "../../../emails/trade-emails.js";
import type { MatchDigestRecipient } from "../../users/repositories/user-preferences.js";
import type { IncomingMatchFeedRow } from "../repositories/friend-group-matches-view.js";

const DIGEST_MATCH_LIMIT = 500;

export const TRADE_MATCH_DIGEST_SETTING = "trade-match-digest";

export interface TradeMatchDigestDeps extends EmailDeps {
  repos: Repos;
  sinceTimestamp: Date | null;
}

export interface TradeMatchDigestResult {
  recipients: number;
  emailsSent: number;
  matches: number;
  failed: number;
  matchesDropped: number;
}

export function isTradeMatchDigestNoop(
  result: TradeMatchDigestResult & { storeStock?: { emailsSent: number; failed: number } },
): boolean {
  return (
    result.recipients === 0 &&
    result.emailsSent === 0 &&
    result.matches === 0 &&
    (result.storeStock?.emailsSent ?? 0) === 0 &&
    (result.storeStock?.failed ?? 0) === 0
  );
}

export function extractDigestWatermark(result: unknown): Date | null {
  if (result === null || typeof result !== "object") {
    return null;
  }
  const candidate = (result as { lastRunAt?: unknown }).lastRunAt;
  if (typeof candidate !== "string") {
    return null;
  }
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * One digest job run. The run's start becomes the next run's watermark. A run that throws
 * mailed nobody, so it keeps the window it started from for the next run.
 * Without `sinceTimestamp`, the window starts at the previous run's watermark.
 */
export async function runTradeMatchDigest<Extra extends object = object>(
  deps: Omit<TradeMatchDigestDeps, "sinceTimestamp">,
  runId: string,
  sinceTimestamp?: Date,
  alongside?: (since: Date, until: Date) => Promise<Extra>,
): Promise<TradeMatchDigestResult & { lastRunAt: string } & Partial<Extra>> {
  const previousRun =
    sinceTimestamp === undefined
      ? await deps.repos.jobRuns.getLatestForResume(JOB_KIND.emailTradeMatchDigest)
      : null;
  const prior = sinceTimestamp ?? extractDigestWatermark(previousRun?.result);
  // From the run start, not its end, so matches created mid-run are not skipped.
  const startedAt = new Date();
  const watermark = { lastRunAt: startedAt.toISOString() };
  let result: TradeMatchDigestResult;
  try {
    result = await sendTradeMatchDigest({ ...deps, sinceTimestamp: prior });
  } catch (error) {
    if (prior !== null) {
      await deps.repos.jobRuns.mergeResult(runId, { lastRunAt: prior.toISOString() });
    }
    throw error;
  }
  let extra: Partial<Extra> = {};
  if (alongside !== undefined && prior !== null) {
    // Stored first: a run that dies in the emails below must not mail the digest again.
    await deps.repos.jobRuns.mergeResult(runId, watermark);
    try {
      extra = await alongside(prior, startedAt);
    } catch (error) {
      deps.log.error({ err: error }, "Failed to send the emails that share the digest window");
    }
  }
  return { ...result, ...watermark, ...extra };
}

interface PendingGroup {
  name: string;
  slug: string;
  rows: IncomingMatchFeedRow[];
  labelByUser: Map<string, string | null>;
}

export async function sendTradeMatchDigest(
  deps: TradeMatchDigestDeps,
): Promise<TradeMatchDigestResult> {
  const { repos, sinceTimestamp } = deps;

  if ((await repos.siteSettings.getBool(TRADE_MATCH_DIGEST_SETTING)) === false) {
    return { recipients: 0, emailsSent: 0, matches: 0, failed: 0, matchesDropped: 0 };
  }

  if (sinceTimestamp === null) {
    return { recipients: 0, emailsSent: 0, matches: 0, failed: 0, matchesDropped: 0 };
  }

  const recipients = await repos.userPreferences.listMatchDigestRecipients();
  let emailsSent = 0;
  let matchesSent = 0;
  let failed = 0;
  let matchesDropped = 0;

  for (const recipient of recipients) {
    let outcome: RecipientOutcome;
    try {
      outcome = await sendRecipientDigest(deps, recipient, sinceTimestamp);
    } catch (error) {
      deps.log.error(
        { err: error, userId: recipient.userId },
        "Failed to build trade match digest",
      );
      failed += 1;
      continue;
    }
    if (outcome === null) {
      continue;
    }
    if (outcome.sent) {
      emailsSent += 1;
      matchesSent += outcome.matches;
    } else {
      failed += 1;
      matchesDropped += outcome.matches;
    }
  }

  return {
    recipients: recipients.length,
    emailsSent,
    matches: matchesSent,
    failed,
    matchesDropped,
  };
}

/** Null when the recipient has nothing new. */
type RecipientOutcome = { sent: boolean; matches: number } | null;

async function sendRecipientDigest(
  deps: TradeMatchDigestDeps,
  recipient: MatchDigestRecipient,
  sinceTimestamp: Date,
): Promise<RecipientOutcome> {
  const { repos, appBaseUrl } = deps;
  const groups = await repos.friendGroups.listGroupsForUser(recipient.userId);
  const pending: PendingGroup[] = [];
  const printingIds = new Set<string>();

  for (const group of groups) {
    const rows = await repos.friendGroupMatches.recentIncomingMatchesForFeed({
      groupId: group.id,
      viewerUserId: recipient.userId,
      limit: DIGEST_MATCH_LIMIT,
      sinceTimestamp,
    });
    if (rows.length === 0) {
      continue;
    }
    for (const row of rows) {
      printingIds.add(row.printingId);
    }
    const members = await repos.friendGroups.listMembers(group.id);
    const labelByUser = new Map<string, string | null>();
    for (const member of members) {
      labelByUser.set(member.userId, member.userName);
    }
    pending.push({ name: group.name, slug: group.slug, rows, labelByUser });
  }

  if (pending.length === 0) {
    return null;
  }

  const nameByPrinting = await repos.catalog.printingNamesByIds([...printingIds]);

  const sections: DigestGroupSection[] = pending.map((group) => ({
    groupName: group.name,
    tradesUrl: appBaseUrl + groupPath(group.slug, "trades"),
    matches: group.rows.map((row) => ({
      cardName: nameByPrinting.get(row.printingId) ?? null,
      counterpartyLabel: group.labelByUser.get(row.counterpartyUserId) ?? null,
    })),
  }));

  const totalMatches = sections.reduce((sum, section) => sum + section.matches.length, 0);
  const sent = await sendChannelEmail(deps, recipient, "tradeMatches", ({ unsubscribeUrl }) =>
    buildTradeMatchDigestEmail({
      locale: recipient.displayLocale,
      recipientName: recipient.name,
      groups: sections,
      unsubscribeUrl,
    }),
  );
  return { sent, matches: totalMatches };
}

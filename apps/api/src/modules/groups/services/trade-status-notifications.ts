import { groupPath } from "@openrift/shared/site-paths";
import {
  getTradeRequestEmailCadence,
  isTradeStatusEmailEnabled,
} from "@openrift/shared/types/api/preferences";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { sendChannelEmail } from "../../../email.js";
import type { TradeStatusUpdateGroup } from "../../../emails/trade-emails.js";
import { buildTradeStatusUpdateEmail } from "../../../emails/trade-emails.js";
import type { EmailNotificationContext } from "../../users/repositories/user-preferences.js";
import type { QueuedStatusEmailRow } from "../repositories/card-trades-emails.js";
import { isRequestGroupDue } from "./trade-notifications.js";

/** Site setting; `"false"` disables sending. Keep in sync with the admin site-settings page. */
const TRADE_STATUS_EMAIL_SETTING = "trade-status-email";

export interface TradeStatusFlushDeps extends EmailDeps {
  repos: Repos;
}

export interface TradeStatusFlushResult {
  pairs: number;
  emailsSent: number;
  events: number;
  failed: number;
  eventsDropped: number;
}

export function isTradeStatusFlushNoop(result: TradeStatusFlushResult): boolean {
  return (
    result.pairs === 0 && result.emailsSent === 0 && result.events === 0 && result.failed === 0
  );
}

function idsByMarker(rows: readonly QueuedStatusEmailRow[]): {
  reservedEmailSentAt: string[];
  closedEmailSentAt: string[];
} {
  const reservedEmailSentAt: string[] = [];
  const closedEmailSentAt: string[] = [];
  for (const row of rows) {
    if (row.event === "reserved") {
      reservedEmailSentAt.push(row.id);
    } else {
      closedEmailSentAt.push(row.id);
    }
  }
  return { reservedEmailSentAt, closedEmailSentAt };
}

async function claimPair(
  repos: Repos,
  rows: readonly QueuedStatusEmailRow[],
): Promise<Set<string>> {
  const { reservedEmailSentAt, closedEmailSentAt } = idsByMarker(rows);
  const claimed = new Set<string>();
  for (const id of await repos.cardTrades.claimStatusEmails(
    "reservedEmailSentAt",
    reservedEmailSentAt,
  )) {
    claimed.add(id);
  }
  for (const id of await repos.cardTrades.claimStatusEmails(
    "closedEmailSentAt",
    closedEmailSentAt,
  )) {
    claimed.add(id);
  }
  return claimed;
}

/** Cadence gating is shared with trade requests, see {@link isRequestGroupDue}. */
export async function flushTradeStatusEmails(
  deps: TradeStatusFlushDeps,
): Promise<TradeStatusFlushResult> {
  const { repos, appBaseUrl } = deps;

  // While off, queued rows are left untouched and resume once turned back on.
  if ((await repos.siteSettings.getBool(TRADE_STATUS_EMAIL_SETTING)) === false) {
    return { pairs: 0, emailsSent: 0, events: 0, failed: 0, eventsDropped: 0 };
  }

  const pending = await repos.cardTrades.listPendingStatusEmails();
  if (pending.length === 0) {
    return { pairs: 0, emailsSent: 0, events: 0, failed: 0, eventsDropped: 0 };
  }

  // The query orders by (recipient, actor, updated_at), so each pair's rows are
  // contiguous and chronological.
  const byPair = Map.groupBy(pending, (row) => `${row.recipientUserId}|${row.actorUserId}`);

  const now = new Date();
  const contextByUser = new Map<string, EmailNotificationContext | undefined>();
  const labelsByGroup = new Map<string, Map<string, string | null>>();
  let pairs = 0;
  let emailsSent = 0;
  let events = 0;
  let failed = 0;
  let eventsDropped = 0;

  for (const rows of byPair.values()) {
    try {
      const [firstRow] = rows;
      if (!firstRow) {
        continue;
      }
      const { recipientUserId, actorUserId } = firstRow;

      if (!contextByUser.has(recipientUserId)) {
        contextByUser.set(
          recipientUserId,
          await repos.userPreferences.getEmailNotificationContext(recipientUserId),
        );
      }
      const context = contextByUser.get(recipientUserId);
      if (
        context === undefined ||
        !context.emailVerified ||
        !isTradeStatusEmailEnabled(context.emailNotifications)
      ) {
        await claimPair(repos, rows);
        continue;
      }

      const cadence = getTradeRequestEmailCadence(context.emailNotifications);
      if (
        !isRequestGroupDue(
          cadence,
          rows.map((row) => row.eventAt),
          now,
        )
      ) {
        continue;
      }
      pairs += 1;

      const claimedIds = await claimPair(repos, rows);
      const claimedRows = rows.filter((row) => claimedIds.has(row.id));
      if (claimedRows.length === 0) {
        continue;
      }

      let actorLabel: string | null | undefined;
      const printingIds = new Set<string>();
      for (const row of claimedRows) {
        printingIds.add(row.printingId);
        if (actorLabel === undefined) {
          if (!labelsByGroup.has(row.groupId)) {
            const members = await repos.friendGroups.listMembers(row.groupId);
            const labels = new Map<string, string | null>();
            for (const member of members) {
              labels.set(member.userId, member.userName);
            }
            labelsByGroup.set(row.groupId, labels);
          }
          actorLabel = labelsByGroup.get(row.groupId)?.get(actorUserId) ?? null;
          if (actorLabel === null) {
            const actor = await repos.users.getById(actorUserId);
            actorLabel = actor?.name ?? null;
          }
        }
      }

      const nameByPrinting = await repos.catalog.printingNamesByIds([...printingIds]);

      const sections: TradeStatusUpdateGroup[] = [];
      const sectionByGroup = new Map<string, TradeStatusUpdateGroup>();
      for (const row of claimedRows) {
        let section = sectionByGroup.get(row.groupId);
        if (section === undefined) {
          section = {
            groupName: row.groupName,
            tradesUrl: appBaseUrl + groupPath(row.groupSlug, "trades"),
            updates: [],
          };
          sectionByGroup.set(row.groupId, section);
          sections.push(section);
        }
        section.updates.push({
          cardName: nameByPrinting.get(row.printingId) ?? null,
          quantity: row.quantity,
          event: row.event,
        });
      }

      const sent = await sendChannelEmail(
        deps,
        { userId: recipientUserId, email: context.email },
        "tradeStatus",
        ({ unsubscribeUrl }) =>
          buildTradeStatusUpdateEmail({
            locale: context.displayLocale,
            recipientName: context.name,
            actorName: actorLabel ?? null,
            groups: sections,
            unsubscribeUrl,
          }),
        { actorUserId },
      );
      if (sent) {
        emailsSent += 1;
        events += claimedRows.length;
      } else {
        failed += 1;
        eventsDropped += claimedRows.length;
      }
    } catch (error) {
      failed += 1;
      deps.log.error(
        {
          err: error,
          recipientUserId: rows[0]?.recipientUserId,
          actorUserId: rows[0]?.actorUserId,
        },
        "Failed to flush trade status emails for a pair",
      );
    }
  }

  return { pairs, emailsSent, events, failed, eventsDropped };
}

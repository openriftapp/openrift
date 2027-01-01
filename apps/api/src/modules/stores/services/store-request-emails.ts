import { isStoreRequestEmailEnabled } from "@openrift/shared/types/api/preferences";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { sendChannelEmail } from "../../../email.js";
import { buildStoreRequestEmail } from "../../../emails/store-claim-emails.js";
import {
  isRequestGroupDue,
  TRADE_REQUEST_EMAIL_SETTING,
} from "../../groups/services/trade-notifications.js";
import type { StoreRequestNoticeRow } from "../repositories/store-requests.js";

export interface StoreRequestFlushResult {
  emailsSent: number;
  requests: number;
  failed: number;
}

async function announce(
  deps: EmailDeps & { repos: Repos },
  rows: readonly StoreRequestNoticeRow[],
): Promise<number> {
  const { repos } = deps;
  const [first] = rows;
  if (first === undefined) {
    return 0;
  }
  const names = await repos.catalog.printingNamesByIds([
    ...new Set(rows.map((row) => row.printingId)),
  ]);
  const players = new Map<string, string | null>();
  for (const playerUserId of new Set(rows.map((row) => row.playerUserId))) {
    const player = await repos.users.getById(playerUserId);
    players.set(playerUserId, player?.name ?? null);
  }
  const lines = rows.map((row) => ({
    event: row.event,
    playerName: players.get(row.playerUserId) ?? null,
    cardName: names.get(row.printingId) ?? null,
    quantity: row.quantity,
    list: row.isSale ? ("selling" as const) : ("buying" as const),
    condition: row.condition,
    priceCents: row.priceCents,
  }));
  let sent = 0;
  for (const userId of await repos.storeRequests.staffUserIds(first.storeId)) {
    const account = await repos.userPreferences.getEmailNotificationContext(userId);
    if (
      account?.emailVerified !== true ||
      !isStoreRequestEmailEnabled(account.emailNotifications)
    ) {
      continue;
    }
    const delivered = await sendChannelEmail(
      deps,
      { userId, email: account.email },
      "storeRequests",
      ({ unsubscribeUrl }) =>
        buildStoreRequestEmail({
          locale: account.displayLocale,
          recipientName: account.name,
          storeName: first.storeName,
          currency: first.currency === "USD" ? "USD" : "EUR",
          lines: lines.filter((_line, index) => rows[index]?.playerUserId !== userId),
          url: `${deps.appBaseUrl}/stores/${first.storeSlug}/cards/requests`,
          unsubscribeUrl,
        }),
      { storeId: first.storeId },
    );
    sent += delivered ? 1 : 0;
  }
  return sent;
}

/**
 * One email to a store's owners and managers for the requests of a burst that has settled, and
 * for agreed requests a player cancelled. A failure for one store never stops the others.
 */
export async function flushStoreRequestEmails(
  deps: EmailDeps & { repos: Repos },
): Promise<StoreRequestFlushResult> {
  const { repos } = deps;
  const result = { emailsSent: 0, requests: 0, failed: 0 };
  // Rows stay queued while the switch is off and go out once it is back on.
  if ((await repos.siteSettings.getBool(TRADE_REQUEST_EMAIL_SETTING)) === false) {
    return result;
  }
  const pending = await repos.storeRequests.unannounced();
  const now = new Date();
  for (const rows of Map.groupBy(pending, (row) => row.storeId).values()) {
    try {
      const requests = rows.filter((row) => row.event === "request");
      const isDue = isRequestGroupDue(
        "5min",
        requests.map((row) => row.createdAt),
        now,
      );
      const claimed = new Set([
        ...(isDue ? await repos.cardTrades.claimRequestEmails(requests.map((row) => row.id)) : []),
        ...(await repos.cardTrades.claimStatusEmails(
          "closedEmailSentAt",
          rows.filter((row) => row.event === "cancelled").map((row) => row.id),
        )),
      ]);
      const announced = rows.filter((row) => claimed.has(row.id));
      if (announced.length === 0) {
        continue;
      }
      result.emailsSent += await announce(deps, announced);
      result.requests += announced.length;
    } catch (error) {
      result.failed += 1;
      deps.log.error(
        { err: error, storeId: rows[0]?.storeId },
        "Failed to announce store requests",
      );
    }
  }
  return result;
}
